/**
 * AddPaperModal — 논문 추가(명세). 로컬 state로 2스텝 전환.
 * A(input): 통합입력 + PDF 드롭존, "추가" 비활성(입력 없으면).
 * B(preview): 수집 프리뷰 + 분류 3옵션("나중에 분류"도 옵션박스). "저장" → onClose.
 * 실제 수집은 mock(api.ingest) — Phase D에서 async 수집·폴링으로 교체.
 */

import { useState } from "react";
import { ingest } from "../api";
import type { IngestResponse } from "../types";

interface AddPaperModalProps {
  onClose: () => void;
}

/** null = "나중에 분류"(라이브러리에만 저장) */
type Picked = string | null;

export default function AddPaperModal({ onClose }: AddPaperModalProps) {
  const [step, setStep] = useState<"input" | "preview">("input");
  const [input, setInput] = useState("");
  const [data, setData] = useState<IngestResponse | null>(null);
  const [picked, setPicked] = useState<Picked>(null);

  function goPreview() {
    if (!input.trim()) return;
    const res = ingest(input.trim());
    setData(res);
    setPicked(res.classifications.find((c) => c.recommended)?.project_id ?? null);
    setStep("preview");
  }

  const pickedName = data?.classifications.find((c) => c.project_id === picked)?.name;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-t-overlay p-6"
      onClick={onClose}
    >
      <div
        className="w-[460px] max-w-full overflow-hidden rounded-r-14 bg-t-bg shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-t-border-2 px-5 py-3.5">
          <h2 className="text-t-15 font-bold tracking-[-0.16px] text-t-text">논문 추가</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-r-5 px-1.5 text-t-15 text-t-text-3 hover:bg-t-chip"
          >
            ✕
          </button>
        </div>

        {step === "input" ? (
          <>
            <div className="px-5 py-4">
              <div className="mb-1.5 text-t-11 font-semibold uppercase tracking-[0.19px] text-t-label">
                arXiv ID 또는 URL
              </div>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && goPreview()}
                placeholder="1602.05629"
                className="w-full rounded-r-8 border border-t-border bg-t-bg px-3 py-2 text-t-13 text-t-text outline-none focus:border-accent"
              />
              <div className="mt-1.5 text-t-11 text-t-text-3">
                예: 1602.05629 또는 arxiv.org/abs/1602.05629
              </div>

              <div className="mt-4 flex flex-col items-center justify-center rounded-r-10 border border-dashed border-t-border py-7 text-center">
                <div className="text-t-12.5 font-medium text-t-text-2">PDF를 여기로 끌어다 놓기</div>
                <div className="mt-1 text-t-11 text-t-text-3">또는 클릭해서 파일 선택</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-t-border-2 px-5 py-3.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-r-8 px-3.5 py-2 text-t-12.5 font-medium text-t-text-2 hover:bg-t-chip"
              >
                취소
              </button>
              <button
                type="button"
                onClick={goPreview}
                disabled={!input.trim()}
                className="rounded-r-8 bg-accent px-3.5 py-2 text-t-12.5 font-semibold text-white hover:brightness-95 disabled:opacity-50"
              >
                추가
              </button>
            </div>
          </>
        ) : (
          data && (
            <>
              <div className="px-5 py-4">
                <div className="rounded-r-10 border border-t-border-2 bg-t-bg-subtle p-3.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-t-11.5 font-medium text-t-success">
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-t-success-soft text-t-9 text-t-success">
                      ✓
                    </span>
                    arXiv에서 수집 완료
                  </div>
                  <div className="text-t-13 font-semibold leading-snug text-t-text">
                    {data.paper.title}
                  </div>
                  <div className="mt-0.5 text-t-11.5 text-t-text-3">
                    {data.paper.authors}
                    {data.paper.year != null && ` · ${data.paper.year}`}
                  </div>
                </div>

                <div className="mb-2 mt-4 flex items-center gap-2">
                  <b className="text-t-12.5 font-semibold text-t-text">어느 프로젝트에 넣을까요?</b>
                  <span className="rounded-r-5 bg-accent-soft px-2 py-0.5 text-t-10 font-semibold text-accent">
                    AI 분류
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {data.classifications.map((c) => {
                    const sel = picked === c.project_id;
                    return (
                      <button
                        key={c.project_id}
                        type="button"
                        onClick={() => setPicked(c.project_id)}
                        className={`flex items-center justify-between rounded-r-8 border px-3 py-2 text-left ${
                          sel ? "border-accent bg-accent-soft" : "border-t-border-2 hover:bg-t-bg-subtle"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-t-score-gray" />
                          <span className="text-t-12.5 font-medium text-t-text">{c.name}</span>
                          {c.recommended && (
                            <span className="rounded-r-4 bg-accent-soft px-1.5 py-0.5 text-t-9.5 font-semibold text-accent">
                              추천
                            </span>
                          )}
                        </span>
                        <span className="text-t-12 tabular-nums text-t-text-2">{c.score.toFixed(2)}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPicked(null)}
                    className={`rounded-r-8 border px-3 py-2 text-left text-t-12 font-medium ${
                      picked === null
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-t-border-2 text-t-text-2 hover:bg-t-bg-subtle"
                    }`}
                  >
                    나중에 분류 (라이브러리에만 저장)
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-t-border-2 px-5 py-3.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-r-8 px-3.5 py-2 text-t-12.5 font-medium text-t-text-2 hover:bg-t-chip"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-r-8 bg-accent px-3.5 py-2 text-t-12.5 font-semibold text-white hover:brightness-95"
                >
                  {picked ? `${pickedName}에 저장` : "라이브러리에 저장"}
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
