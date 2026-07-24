/**
 * EngineBadge — LLM 전송 대상 상시 노출(안전명세 S6).
 * 사이드바 하단에서 provider(클라우드/Ollama)와 실제모델 여부를 표시.
 */

import type { Health } from "../types";

interface EngineBadgeProps {
  health: Health | null;
}

const PROVIDER_LABEL: Record<string, string> = {
  cloud: "클라우드 LLM",
  ollama: "로컬 Ollama",
};

export default function EngineBadge({ health }: EngineBadgeProps) {
  if (!health) return null;
  const provider = PROVIDER_LABEL[health.llm_provider] ?? health.llm_provider ?? "?";
  return (
    <div
      title="LLM 요청이 나가는 대상 (상시 노출)"
      className="mb-2 flex items-center gap-2 rounded-r-8 bg-t-chip px-2.5 py-2 text-t-12 text-t-text-2"
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
          health.real_model ? "bg-t-success" : "bg-t-text-3"
        }`}
      />
      <span>
        {provider} · {health.real_model ? "실제 모델" : "스텁"}
      </span>
    </div>
  );
}
