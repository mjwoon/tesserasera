/**
 * AddPaperModal — 논문 추가(명세 §G). D4: 실제 수집·폴링·분류·링크.
 * input: arXiv ID/URL 입력 → `ingest`(202/200).
 * preview: 수집 카드 + 요약 상태(폴링) + AI 분류 옵션(embed done 시) + "나중에 분류".
 *   - 폴링: getPaper 1.5s → summary done/failed 시 종료. embed done 시 getClassification.
 *   - 저장: 선택 프로젝트면 linkPaper(분류 확정), "나중에 분류"면 링크 없이 라이브러리에만.
 *     분류는 추천→클릭 확정, 자동 저장 금지(안전명세 S6).
 */

import { useEffect, useRef, useState } from "react";
import { engineErrorMessage, getClassification, getPaper, ingest, linkPaper } from "../api";
import type { Classification, Paper } from "../types";

interface AddPaperModalProps {
  onClose: () => void;
  /** 저장 완료 → App이 라이브러리·프로젝트 갱신 */
  onSaved?: (paperId: string) => void;
}

const POLL_INTERVAL_MS = 1500;

/** null = "나중에 분류"(라이브러리에만 저장) */
type Picked = string | null;

export default function AddPaperModal({ onClose, onSaved }: AddPaperModalProps) {
  const [step, setStep] = useState<"input" | "preview">("input");
  const [input, setInput] = useState("");
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const [paper, setPaper] = useState<Paper | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [classifications, setClassifications] = useState<Classification[] | null>(null);
  const [picked, setPicked] = useState<Picked>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const paperId = paper?.id ?? null;

  async function startIngest() {
    if (!input.trim() || ingesting) return;
    setIngesting(true);
    setIngestError(null);
    try {
      const res = await ingest(input.trim());
      setPaper(res.paper);
      setDuplicate(res.duplicate);
      setClassifications(null);
      setPicked(null);
      setStep("preview");
    } catch (e) {
      setIngestError(engineErrorMessage(e));
    } finally {
      setIngesting(false);
    }
  }

  /* 폴링: summary done/failed까지 getPaper, embed done 시 분류 1회. */
  const classFetched = useRef(false);
  useEffect(() => {
    if (step !== "preview" || !paperId) return;
    classFetched.current = false;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      try {
        const p = await getPaper(paperId);
        if (cancelled || !p) return;
        setPaper(p);
        if (!classFetched.current && p.embed_status === "done") {
          classFetched.current = true;
          const c = await getClassification(p.id);
          if (!cancelled && c.ready) {
            setClassifications(c.classifications);
            setPicked((cur) => cur ?? c.classifications.find((x) => x.recommended)?.project_id ?? null);
          }
        }
        if (p.summary_status === "done" || p.summary_status === "failed") return; // 종료
      } catch {
        /* 일시 실패 — 계속 폴링 */
      }
      if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    tick(); // 즉시 1회

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [step, paperId]);

  async function save() {
    if (!paper || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (picked) await linkPaper(paper.id, picked);
      onSaved?.(paper.id);
      onClose();
    } catch (e) {
      setSaveError(engineErrorMessage(e));
      setSaving(false);
    }
  }

  const pickedName = classifications?.find((c) => c.project_id === picked)?.name;
  const summaryStatus = paper?.summary_status;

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
                onKeyDown={(e) => e.key === "Enter" && startIngest()}
                placeholder="1602.05629"
                className="w-full rounded-r-8 border border-t-border bg-t-bg px-3 py-2 text-t-13 text-t-text outline-none focus:border-accent"
              />
              <div className="mt-1.5 text-t-11 text-t-text-3">
                예: 1602.05629 또는 arxiv.org/abs/1602.05629
              </div>

              <div className="mt-4 flex flex-col items-center justify-center rounded-r-10 border border-dashed border-t-border py-7 text-center">
                <div className="text-t-12.5 font-medium text-t-text-2">PDF를 여기로 끌어다 놓기</div>
                <div className="mt-1 text-t-11 text-t-text-3">또는 클릭해서 파일 선택 (Phase E)</div>
              </div>

              {ingestError && <div className="mt-3 text-t-12 text-t-warn">{ingestError}</div>}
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
                onClick={startIngest}
                disabled={!input.trim() || ingesting}
                className="rounded-r-8 bg-accent px-3.5 py-2 text-t-12.5 font-semibold text-white hover:brightness-95 disabled:opacity-50"
              >
                {ingesting ? "수집 중…" : "추가"}
              </button>
            </div>
          </>
        ) : (
          paper && (
            <>
              <div className="px-5 py-4">
                <div className="rounded-r-10 border border-t-border-2 bg-t-bg-subtle p-3.5">
                  {duplicate ? (
                    <div className="mb-1.5 text-t-11.5 font-medium text-t-text-2">
                      이미 라이브러리에 있어요
                    </div>
                  ) : (
                    <div className="mb-1.5 flex items-center gap-1.5 text-t-11.5 font-medium text-t-success">
                      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-t-success-soft text-t-9 text-t-success">
                        ✓
                      </span>
                      arXiv에서 수집 완료
                    </div>
                  )}
                  <div className="text-t-13 font-semibold leading-snug text-t-text">
                    {paper.title}
                  </div>
                  <div className="mt-0.5 text-t-11.5 text-t-text-3">
                    {paper.authors}
                    {paper.year != null && ` · ${paper.year}`}
                  </div>
                  {/* 요약 상태(폴링) */}
                  {(summaryStatus === "pending" || summaryStatus === "processing") && (
                    <div className="mt-2 flex items-center gap-1.5 text-t-11 text-accent">
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-accent border-t-transparent" />
                      AI 요약 생성 중…
                    </div>
                  )}
                  {summaryStatus === "failed" && (
                    <div className="mt-2 text-t-11 text-t-warn">
                      요약 생성 실패 — 논문은 저장돼요(상세에서 재생성).
                    </div>
                  )}
                </div>

                <div className="mb-2 mt-4 flex items-center gap-2">
                  <b className="text-t-12.5 font-semibold text-t-text">어느 프로젝트에 넣을까요?</b>
                  <span className="rounded-r-5 bg-accent-soft px-2 py-0.5 text-t-10 font-semibold text-accent">
                    AI 분류
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {classifications === null ? (
                    <div className="flex items-center gap-1.5 rounded-r-8 border border-t-border-2 px-3 py-2.5 text-t-12 text-t-text-3">
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-t-border-2 border-t-accent" />
                      분류 준비 중…
                    </div>
                  ) : (
                    classifications.map((c) => {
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
                    })
                  )}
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

                {saveError && <div className="mt-3 text-t-12 text-t-warn">{saveError}</div>}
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
                  onClick={save}
                  disabled={saving}
                  className="rounded-r-8 bg-accent px-3.5 py-2 text-t-12.5 font-semibold text-white hover:brightness-95 disabled:opacity-50"
                >
                  {saving ? "저장 중…" : picked ? `${pickedName}에 저장` : "라이브러리에 저장"}
                </button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
