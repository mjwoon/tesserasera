/**
 * Tesserasera 프론트 구동 드라이버 — headless Chromium으로 화면을 열어 스크린샷.
 *
 * 사용:
 *   node screenshot.mjs <shots.json>
 *   node screenshot.mjs --url http://localhost:5173/?state=empty --out d1.png
 *
 * shots.json 형식:
 *   { "base": "http://localhost:5173", "outDir": "/abs/dir",
 *     "shots": [ { "name": "d1", "path": "/?state=empty" },
 *                { "name": "d2", "path": "/", "clickText": "You Only Look Once" } ] }
 *
 * 왜 이렇게까지: playwright 브라우저는 버전(빌드번호)마다 별도 실행파일이라
 * npx로 불러온 playwright가 요구하는 빌드와 로컬 설치본이 어긋나면
 * "Executable doesn't exist"로 죽는다. 아래는 (1) playwright 모듈을 npx 캐시/로컬에서
 * 자동 탐색하고 (2) 기본 실행 실패 시 설치된 chromium_headless_shell을 찾아 재시도한다.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const require = createRequire(import.meta.url);

/** playwright 모듈 경로 해석: 프로젝트 node_modules → npx 캐시 순. */
function resolvePlaywright() {
  try {
    return require.resolve("playwright");
  } catch {
    /* fall through */
  }
  const npx = join(homedir(), ".npm", "_npx");
  if (existsSync(npx)) {
    for (const hash of readdirSync(npx)) {
      const cand = join(npx, hash, "node_modules", "playwright", "index.mjs");
      if (existsSync(cand)) return cand;
    }
  }
  throw new Error(
    "playwright 모듈을 찾지 못함. `npx playwright --version`으로 한 번 받아두거나 `npm i -D playwright`.",
  );
}

/** 설치된 chrome-headless-shell 실행파일을 찾음(가장 높은 빌드 우선). */
function findInstalledChromium() {
  const cacheDirs = [
    join(homedir(), "Library", "Caches", "ms-playwright"), // macOS
    join(homedir(), ".cache", "ms-playwright"), // linux
  ];
  for (const dir of cacheDirs) {
    if (!existsSync(dir)) continue;
    const shells = readdirSync(dir)
      .filter((d) => d.startsWith("chromium_headless_shell-"))
      .sort()
      .reverse();
    for (const s of shells) {
      const base = join(dir, s);
      for (const sub of readdirSync(base)) {
        const exe = join(base, sub, "chrome-headless-shell");
        if (existsSync(exe)) return exe;
      }
    }
  }
  return null;
}

const pwPath = resolvePlaywright();
const { chromium } = await import(pwPath);

async function launch() {
  try {
    return await chromium.launch({ args: ["--no-sandbox"] });
  } catch (e) {
    if (!/Executable doesn't exist/.test(String(e))) throw e;
    const exe = findInstalledChromium();
    if (exe) {
      console.error(`[fallback] 설치된 chromium 사용: ${exe}`);
      return await chromium.launch({ args: ["--no-sandbox"], executablePath: exe });
    }
    console.error("[hint] `npx playwright install chromium` 을 한 번 실행하면 깔끔히 해결됨.");
    throw e;
  }
}

/* ── 인자 파싱 ─────────────────────────────────────────────────────────── */
const argv = process.argv.slice(2);
let config;
if (argv[0] && !argv[0].startsWith("--")) {
  config = JSON.parse(readFileSync(argv[0], "utf8"));
} else {
  const get = (f) => {
    const i = argv.indexOf(f);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const url = get("--url") ?? "http://localhost:5173/";
  const out = get("--out") ?? "shot.png";
  config = { base: "", outDir: ".", shots: [{ name: out.replace(/\.png$/, ""), path: url }] };
}

const browser = await launch();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));

/**
 * 액션 실행. React 컨트롤드 인풋은 eval 대입 말고 fill/type로(onChange 태움).
 * 지원: {click:"텍스트"} {clickRole:{role,name}} {fill:{sel,value}} {press:"Enter"} {wait:ms}
 */
async function runAction(a) {
  if (a.click) await page.getByText(a.click, { exact: false }).first().click();
  else if (a.clickRole) await page.getByRole(a.clickRole.role, { name: a.clickRole.name }).first().click();
  else if (a.fill) await page.fill(a.fill.sel, a.fill.value);
  else if (a.press) await page.keyboard.press(a.press);
  else if (a.wait) await page.waitForTimeout(a.wait);
}

for (const shot of config.shots) {
  const url = (config.base ?? "") + shot.path;
  await page.goto(url, { waitUntil: "networkidle" });
  if (shot.clickText) await page.getByText(shot.clickText, { exact: false }).first().click();
  for (const a of shot.actions ?? []) await runAction(a);
  await page.waitForTimeout(shot.wait ?? 400);
  const outPath = join(config.outDir ?? ".", `${shot.name}.png`);
  await page.screenshot({ path: outPath });
  console.log("shot:", outPath);
}

console.log("CONSOLE_ERRORS:", errors.length ? JSON.stringify(errors, null, 2) : "none");
await browser.close();
process.exit(errors.length ? 1 : 0);
