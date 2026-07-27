/**
 * Boot — 엔진 부트 게이트(B3·B5, D2). App 앞단에서 3-프로세스 연결을 세운다.
 *
 * 흐름(참조 TesseraseraApp.jsx 상태머신 이식):
 *   get_engine_info(Rust) → configureEngine → /health 폴링
 *   → api_key_present(1회) → model_status(downloading|loading|ready|error)
 * effectiveMock(브라우저 단독 dev)이면 부트를 건너뛰고 바로 App(mock·?state= 프리뷰 유지).
 *
 * 토큰은 configureEngine로 api.ts 클로저에만 주입 — 여기서도 로그·state에 남기지 않는다(S2).
 */

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { configureEngine, effectiveMock, getHealth, retryModel } from "./api";
import App from "./App";
import Splash, { type SplashPhase } from "./components/Splash";
import KeyPrompt from "./components/KeyPrompt";

// 상한(참조와 동일): 무한 스플래시 방지(UC-S1 E1) · 모델 다운로드 stall 가드(A5)
const HEALTH_TIMEOUT_MS = 90_000;
const HEALTH_INTERVAL_MS = 1_000;
const MODEL_TIMEOUT_MS = 600_000;

type BootState = "loading" | "needkey" | "ready" | "error" | "modelerror";

interface EngineInfo {
  base_url: string;
  token: string;
}

/**
 * dev 전용 부트 화면 미리보기: 브라우저 단독 dev에선 부트가 스킵되므로
 * `?boot=engine|downloading|loadingmodel|error|modelerror|needkey`로 각 화면을 강제 렌더.
 * effectiveMock일 때만 동작. Tauri 실경로엔 영향 없음.
 */
function bootPreview(): JSX.Element | null {
  if (!effectiveMock || typeof window === "undefined") return null;
  const b = new URLSearchParams(window.location.search).get("boot");
  switch (b) {
    case "engine":
      return <Splash phase="engine" />;
    case "downloading":
      return <Splash phase="downloading" />;
    case "loadingmodel":
      return <Splash phase="loading" />;
    case "error":
      return <Splash error onRetry={() => {}} />;
    case "modelerror":
      return <Splash modelError onRetry={() => {}} />;
    case "needkey":
      return <KeyPrompt onSaved={() => {}} />;
    default:
      return null;
  }
}

export default function Boot() {
  const [state, setState] = useState<BootState>(effectiveMock ? "ready" : "loading");
  const [phase, setPhase] = useState<SplashPhase>("engine");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (effectiveMock) return; // 브라우저 단독 dev: 엔진 부팅 없이 mock
    let cancelled = false;

    (async () => {
      setState("loading");
      setPhase("engine");
      // 1) Rust에서 엔진 URL·토큰 수신 → api.ts 클로저에 주입(로깅 금지)
      try {
        const info = await invoke<EngineInfo>("get_engine_info");
        configureEngine(info.base_url, info.token);
      } catch {
        if (!cancelled) setState("error");
        return;
      }
      // 2) 엔진 첫 접촉 대기(상한 HEALTH_TIMEOUT_MS)
      const engineDeadline = Date.now() + HEALTH_TIMEOUT_MS;
      let contacted = false;
      let modelDeadline = 0;
      while (!cancelled) {
        try {
          const h = await getHealth();
          if (cancelled) return;
          // 3) API 키 확인(B4) — 최초 접촉 시 1회
          if (!contacted) {
            let hasKey = true;
            try {
              hasKey = await invoke<boolean>("api_key_present");
            } catch {
              hasKey = false;
            }
            if (!hasKey) {
              if (!cancelled) setState("needkey");
              return;
            }
            contacted = true;
            modelDeadline = Date.now() + MODEL_TIMEOUT_MS;
          }
          // 4) 모델 준비 대기(A5): ready→메인, error→재시도, 그 외→진행 표시
          const ms = h.model_status;
          if (ms === "ready") {
            if (!cancelled) setState("ready");
            return;
          }
          if (ms === "error") {
            if (!cancelled) setState("modelerror");
            return;
          }
          if (!cancelled) setPhase(ms === "downloading" ? "downloading" : "loading");
          if (Date.now() >= modelDeadline) {
            if (!cancelled) setState("error");
            return;
          }
        } catch {
          /* 엔진 미기동(연결 거부) — 재시도 */
        }
        if (!contacted && Date.now() >= engineDeadline) {
          if (!cancelled) setState("error");
          return;
        }
        await new Promise((r) => setTimeout(r, HEALTH_INTERVAL_MS));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function onRetryModel() {
    await retryModel();
    setAttempt((a) => a + 1);
  }

  const preview = bootPreview();
  if (preview) return preview;

  if (state === "loading") return <Splash phase={phase} />;
  if (state === "error") return <Splash error onRetry={() => setAttempt((a) => a + 1)} />;
  if (state === "modelerror") return <Splash modelError onRetry={onRetryModel} />;
  if (state === "needkey") return <KeyPrompt onSaved={() => setAttempt((a) => a + 1)} />;
  return <App />;
}
