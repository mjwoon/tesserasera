use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::atomic::{AtomicI32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{Manager, State};
use uuid::Uuid;

#[cfg(unix)]
use std::os::unix::process::CommandExt;

/// PGID of the running engine group (== child PID because of process_group(0)).
/// 0 = none. Read by the signal handler thread, which cannot reach Tauri state.
static ENGINE_PGID: AtomicI32 = AtomicI32::new(0);

/// Runtime engine state. The session token is generated fresh each run and
/// never persisted (S2). It is NEVER written to logs — only the port is logged.
struct EngineState {
    child: Mutex<Option<Child>>,
    port: u16,
    token: String,
}

#[derive(Serialize)]
struct EngineInfo {
    base_url: String,
    token: String,
}

/// Read side of the engine state for the frontend (used by B3).
#[tauri::command]
fn get_engine_info(state: State<EngineState>) -> EngineInfo {
    EngineInfo {
        base_url: format!("http://127.0.0.1:{}", state.port),
        token: state.token.clone(),
    }
}

/// Whether an Anthropic API key is available (keychain, or dev .env). No value
/// is ever returned — only presence (S2).
#[tauri::command]
fn api_key_present() -> bool {
    !resolve_api_key().is_empty()
}

/// Store a user-provided API key in the OS keychain and restart the engine so
/// it picks up the key via env (S2/A2). The key value is never logged.
#[tauri::command]
fn set_api_key(key: String, state: State<EngineState>) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("empty key".to_string());
    }
    store_api_key(key.trim())?;
    respawn_engine(&state);
    Ok(())
}

/// Discover a free TCP port on the loopback interface (no hardcoding, S4).
/// NOTE: there is a small race window between releasing this listener and
/// uvicorn re-binding the same port. Acknowledged only — not handled.
fn find_free_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    Ok(port) // listener dropped here -> port released
}

/// Repository root = parent of the src-tauri crate directory.
fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri has a parent")
        .to_path_buf()
}

/// File that records the engine PGID of the current run, so that if the parent
/// dies uncatchably (SIGKILL) the NEXT startup can reap the orphaned group.
fn pidfile_path() -> PathBuf {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".tesserasera").join("engine.pgid")
}

fn write_pidfile(pgid: i32) {
    let p = pidfile_path();
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(&p, pgid.to_string());
}

fn remove_pidfile() {
    let _ = std::fs::remove_file(pidfile_path());
}

/// Confirm the given PGID still hosts *our* engine (guards against PID reuse
/// pointing us at an unrelated process). Scans all processes for the group.
fn is_our_engine_group(pgid: i32) -> bool {
    let out = Command::new("ps").args(["-ax", "-o", "pgid=,command="]).output();
    if let Ok(o) = out {
        let s = String::from_utf8_lossy(&o.stdout);
        let want = pgid.to_string();
        for line in s.lines() {
            let line = line.trim_start();
            if let Some((pg, cmd)) = line.split_once(char::is_whitespace) {
                if pg == want && cmd.contains("uvicorn app.main:app") {
                    return true;
                }
            }
        }
    }
    false
}

/// On startup: if a pidfile from a previous (crashed) run points at a still-live
/// engine group, reap it before spawning a fresh one. Handles the SIGKILL path.
fn cleanup_stale_engine() {
    let p = pidfile_path();
    let content = match std::fs::read_to_string(&p) {
        Ok(c) => c,
        Err(_) => return,
    };
    let pgid: i32 = match content.trim().parse() {
        Ok(v) => v,
        Err(_) => {
            let _ = std::fs::remove_file(&p);
            return;
        }
    };
    if is_our_engine_group(pgid) {
        #[cfg(unix)]
        unsafe {
            libc::kill(-pgid, libc::SIGTERM);
        }
        std::thread::sleep(Duration::from_millis(400));
        #[cfg(unix)]
        unsafe {
            libc::kill(-pgid, libc::SIGKILL);
        }
        println!(
            "[tesserasera] reaped stale engine group pgid {} from previous run",
            pgid
        );
    }
    let _ = std::fs::remove_file(&p);
}

const KEYCHAIN_SERVICE: &str = "tesserasera";
const KEYCHAIN_ACCOUNT: &str = "anthropic_api_key";

/// Read the key from the OS keychain (may trigger a macOS access prompt for an
/// unsigned/ad-hoc-signed dev binary). Empty string if absent/unreadable.
fn read_keychain_key() -> String {
    if let Ok(entry) = keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT) {
        if let Ok(pw) = entry.get_password() {
            return pw;
        }
    }
    String::new()
}

/// Read the key from the repo .env (dev convenience). Empty string if absent.
fn read_env_key() -> String {
    let _ = dotenvy::from_path(repo_root().join(".env"));
    std::env::var("ANTHROPIC_API_KEY").unwrap_or_default()
}

/// Resolve the Anthropic API key (S2 / A2). Precedence:
///   • release build              : keychain → none        (keychain-only; .env compiled out)
///   • dev build (default)        : .env → none            (NEVER touches keychain → no prompt)
///   • dev build + TESSERA_FORCE_KEYCHAIN=1 : keychain → .env → none  (exercise keychain/KeyPrompt path)
/// The key VALUE is never logged — only its source (env(dev)|keychain|none) is reported.
fn resolve_api_key() -> String {
    #[cfg(debug_assertions)]
    {
        let force_keychain = std::env::var("TESSERA_FORCE_KEYCHAIN").ok().as_deref() == Some("1");
        if force_keychain {
            let k = read_keychain_key();
            if !k.is_empty() {
                println!("[tesserasera] api key source: keychain");
                return k;
            }
            let e = read_env_key();
            if !e.is_empty() {
                println!("[tesserasera] api key source: env(dev)");
                return e;
            }
        } else {
            // Default dev: .env only. Keychain is intentionally NOT read so the
            // macOS access prompt never appears on ad-hoc-signed dev builds.
            // (Testing the keychain/KeyPrompt path in dev → set TESSERA_FORCE_KEYCHAIN=1.)
            let e = read_env_key();
            if !e.is_empty() {
                println!("[tesserasera] api key source: env(dev)");
                return e;
            }
        }
        println!("[tesserasera] api key source: none");
        return String::new();
    }
    #[cfg(not(debug_assertions))]
    {
        // Release: keychain only. No .env fallback (S2 — no plaintext key in files).
        let k = read_keychain_key();
        if !k.is_empty() {
            println!("[tesserasera] api key source: keychain");
            return k;
        }
        println!("[tesserasera] api key source: none");
        String::new()
    }
}

/// Store the API key in the OS keychain (never a plaintext file). Errors carry
/// no key material.
fn store_api_key(key: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_ACCOUNT)
        .map_err(|_| "keychain entry init failed".to_string())?;
    entry
        .set_password(key)
        .map_err(|_| "keychain save failed".to_string())
}

/// Spawn the Python engine as a child in its OWN process group so the whole
/// tree (uv -> uvicorn/python) can be signalled as a unit. Binds 127.0.0.1 (S4).
fn spawn_engine(port: u16, token: &str) -> std::io::Result<Child> {
    let root = repo_root();
    let engine_dir = root.join("engine");

    // B4: key comes from the OS keychain (dev may fall back to .env). Injected
    // via env only (S2); the value is never logged.
    let api_key = resolve_api_key();

    let mut cmd = Command::new("uv");
    cmd.arg("run")
        .arg("uvicorn")
        .arg("app.main:app")
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .current_dir(&engine_dir)
        .env("ENGINE_PORT", port.to_string())
        .env("ENGINE_TOKEN", token)
        .env("ANTHROPIC_API_KEY", api_key);

    #[cfg(unix)]
    {
        // setpgid(0, 0): child leads a new process group whose PGID == its PID.
        cmd.process_group(0);
    }

    cmd.spawn()
}

/// Minimal dependency-free HTTP GET /health probe over a raw TCP socket.
fn probe_health(port: u16) -> bool {
    let addr = format!("127.0.0.1:{}", port);
    let mut stream = match TcpStream::connect_timeout(
        &addr.parse().expect("valid loopback addr"),
        Duration::from_millis(800),
    ) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(1500)));
    let req = "GET /health HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = Vec::new();
    let _ = stream.read_to_end(&mut buf);
    let head = String::from_utf8_lossy(&buf);
    head.lines().next().map_or(false, |line| line.contains(" 200"))
}

/// Poll /health until ready (or timeout), logging outcome + cold start time.
/// Only the port and timing are logged — never token/key.
fn wait_for_health(port: u16) {
    let start = Instant::now();
    let deadline = start + Duration::from_secs(90);
    loop {
        if probe_health(port) {
            println!(
                "[tesserasera] engine healthy on 127.0.0.1:{} (cold start {:.1}s)",
                port,
                start.elapsed().as_secs_f32()
            );
            return;
        }
        if Instant::now() >= deadline {
            eprintln!(
                "[tesserasera] WARNING: /health did not respond on 127.0.0.1:{} within {:.0}s",
                port,
                start.elapsed().as_secs_f32()
            );
            return;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

/// SIGTERM then SIGKILL a process group. Safe no-op if pgid <= 0.
#[cfg(unix)]
fn signal_group(pgid: i32) {
    if pgid <= 0 {
        return;
    }
    unsafe {
        libc::kill(-pgid, libc::SIGTERM);
    }
    std::thread::sleep(Duration::from_millis(400));
    unsafe {
        libc::kill(-pgid, libc::SIGKILL);
    }
}

/// Catch SIGINT (Ctrl-C in `tauri dev`) and SIGTERM so we can reap the engine
/// group before exiting — the engine sits in its own group and would otherwise
/// not receive the terminal's Ctrl-C.
#[cfg(unix)]
fn install_signal_handler() {
    use signal_hook::consts::{SIGINT, SIGTERM};
    use signal_hook::iterator::Signals;

    let mut signals = Signals::new([SIGINT, SIGTERM]).expect("register signal handler");
    std::thread::spawn(move || {
        for sig in signals.forever() {
            let pgid = ENGINE_PGID.load(Ordering::SeqCst);
            signal_group(pgid);
            remove_pidfile();
            println!(
                "[tesserasera] signal {} received; engine group {} terminated",
                sig, pgid
            );
            std::process::exit(0);
        }
    });
}

/// Terminate the engine and its whole process group. Called on graceful app exit.
fn kill_engine(state: &EngineState) {
    let mut guard = state.child.lock().expect("engine child mutex");
    if let Some(mut child) = guard.take() {
        let pid = child.id() as i32;
        #[cfg(unix)]
        {
            signal_group(pid); // SIGTERM+SIGKILL the whole group (negative PID)
        }
        let _ = child.kill();
        let _ = child.wait();
        remove_pidfile();
        ENGINE_PGID.store(0, Ordering::SeqCst);
        println!("[tesserasera] engine (pgid {}) terminated", pid);
    }
}

/// Restart the engine on the SAME port+token (used after set_api_key so the new
/// key is injected via env). Terminates the current group, then spawns fresh.
fn respawn_engine(state: &EngineState) {
    {
        let mut guard = state.child.lock().expect("engine child mutex");
        if let Some(mut child) = guard.take() {
            let pid = child.id() as i32;
            #[cfg(unix)]
            {
                signal_group(pid);
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    } // release lock before re-spawn

    match spawn_engine(state.port, &state.token) {
        Ok(c) => {
            let pgid = c.id() as i32;
            ENGINE_PGID.store(pgid, Ordering::SeqCst);
            write_pidfile(pgid);
            *state.child.lock().expect("engine child mutex") = Some(c);
            println!(
                "[tesserasera] engine respawned on 127.0.0.1:{} (pgid {})",
                state.port, pgid
            );
            let port = state.port;
            std::thread::spawn(move || wait_for_health(port));
        }
        Err(e) => eprintln!("[tesserasera] FAILED to respawn engine: {}", e),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Reap any orphan from a previous crashed run BEFORE binding a new port.
    cleanup_stale_engine();

    let port = find_free_port().expect("no free loopback port available");
    // Session token: 256 bits of randomness, fresh per run, never persisted (S2).
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());

    let child = match spawn_engine(port, &token) {
        Ok(c) => {
            let pgid = c.id() as i32;
            ENGINE_PGID.store(pgid, Ordering::SeqCst);
            write_pidfile(pgid);
            println!(
                "[tesserasera] engine spawned on 127.0.0.1:{} (pgid {})",
                port, pgid
            );
            Some(c)
        }
        Err(e) => {
            eprintln!("[tesserasera] FAILED to spawn engine: {}", e);
            None
        }
    };

    if child.is_some() {
        #[cfg(unix)]
        install_signal_handler();
        std::thread::spawn(move || wait_for_health(port));
    }

    let state = EngineState {
        child: Mutex::new(child),
        port,
        token,
    };

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_engine_info,
            api_key_present,
            set_api_key
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit = event {
                let state: State<EngineState> = app_handle.state();
                kill_engine(&state);
            }
        });
}
