/**
 * KeyPrompt — API 키 최소 입력(B4, S2). 키체인·환경에 키가 없을 때만 표시.
 * 입력값은 이 컴포넌트 로컬 state에만 잠시 머물고 invoke('set_api_key')로 전달 후 즉시 클리어.
 * console·영구 state·DOM 텍스트·에러 메시지에 키 값을 절대 노출하지 않는다(S2).
 */

import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

interface KeyPromptProps {
  /** 키 저장 성공 → 부트 재폴링 */
  onSaved: () => void;
}

function Logo() {
  return (
    <div className="mx-auto mb-5 flex h-8 w-8 items-center justify-center gap-1">
      <span className="h-5 w-2.5 rounded-r-3 bg-accent" />
      <span className="h-5 w-2.5 rounded-r-3 bg-t-score-gray" />
    </div>
  );
}

export default function KeyPrompt({ onSaved }: KeyPromptProps) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await invoke("set_api_key", { key }); // 키체인 저장 + 엔진 재spawn
      setKey(""); // 입력값 즉시 클리어
      onSaved(); // 재부팅 → 재폴링
    } catch {
      setErr("키 저장에 실패했습니다. 다시 시도해 주세요."); // 키 값 미포함
      setBusy(false);
    }
  }

  return (
    <div
      className="flex h-screen w-screen items-center justify-center bg-t-bg text-t-text"
      style={{ fontFamily: FONT_STACK }}
    >
      <form onSubmit={submit} className="w-[420px] max-w-[90%] px-10 text-center">
        <Logo />
        <div className="text-t-15 font-semibold text-t-text">Anthropic API 키가 필요합니다</div>
        <p className="mb-5 mt-2 text-t-13 leading-relaxed text-t-text-2">
          키는 OS 키체인에 안전하게 저장됩니다. 요약·번역 등 클라우드 LLM 기능에 사용됩니다.
        </p>
        <input
          type="password"
          autoComplete="off"
          placeholder="sk-ant-..."
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className="w-full rounded-r-8 border border-t-border bg-t-bg px-3 py-2.5 text-t-13 text-t-text outline-none focus:border-accent"
        />
        {err && <div className="mt-2 text-t-12 text-t-warn">{err}</div>}
        <button
          type="submit"
          disabled={!key.trim() || busy}
          className="mt-4 w-full rounded-r-8 bg-accent py-2.5 text-t-13 font-semibold text-white hover:brightness-95 disabled:opacity-50"
        >
          {busy ? "저장 중…" : "저장"}
        </button>
      </form>
    </div>
  );
}
