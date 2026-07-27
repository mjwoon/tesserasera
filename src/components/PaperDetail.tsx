/**
 * PaperDetail — 라이브러리 우측 상세 패널(명세 A). 폭 440 고정.
 * 3층: 헤더(고정·액션·연결칩) / 본문(subtle·AI요약 배지·SummaryBlock 4개·번역 힌트) / 메타.
 * summary가 null이면 본문을 D 상태(EmptyState)로 대체한다.
 */

import type { Paper, Summary } from "../types";
import Chip from "./Chip";
import EmptyState from "./EmptyState";
import Skeleton from "./Skeleton";
import SummaryBlock from "./SummaryBlock";

interface PaperDetailProps {
  paper: Paper | null;
  /** D3: 상세(GET /papers/{id}) 로딩 중 → 패널 스켈레톤 */
  loading?: boolean;
  /** D3: 상세 로드 실패 → 에러 + 재시도 */
  error?: boolean;
  onRetry?: () => void;
  /** D-3 요약 실패 → 재생성(실제 summary:regenerate는 Phase D). */
  onRegenerate?: (paperId: string) => void;
}

/** 상세 패널 프레임(440 고정). 모든 상태가 공유. */
function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-[440px] shrink-0 flex-col border-l border-t-border bg-t-bg">
      {children}
    </div>
  );
}

const SUMMARY_FIELDS: { key: keyof Summary; label: string }[] = [
  { key: "tldr", label: "TL;DR" },
  { key: "contribution", label: "핵심 기여" },
  { key: "method", label: "방법" },
  { key: "results", label: "결과·한계" },
];

const SOURCE_LABEL: Record<Paper["source_type"], string> = {
  arxiv: "arXiv",
  pdf: "PDF",
};

/** ISO8601 → YYYY-MM-DD */
function fmtDate(iso: string): string {
  return iso.slice(0, 10);
}

/** D-2: 요약 생성 중 — 헤더는 살아있고 본문만 스켈레톤(스피너 + 라벨 안내 + 4블록 자리). */
function SummarizingBody() {
  return (
    <div>
      <div className="mb-4 inline-flex items-center gap-1.5 text-t-12 text-accent">
        <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-accent border-t-transparent" />
        AI 요약 생성 중…
      </div>
      <Skeleton variant="summary-block" count={4} />
    </div>
  );
}

export default function PaperDetail({ paper, loading, error, onRetry, onRegenerate }: PaperDetailProps) {
  if (loading) {
    return (
      <Panel>
        <Skeleton variant="detail" />
      </Panel>
    );
  }
  if (error) {
    return (
      <Panel>
        <EmptyState
          title="상세를 불러오지 못했어요"
          description="네트워크 문제일 수 있어요. 잠시 후 다시 시도해보세요."
          action={onRetry ? { label: "다시 시도", variant: "outline", onClick: onRetry } : undefined}
        />
      </Panel>
    );
  }
  if (!paper) {
    return (
      <Panel>
        <EmptyState title="논문을 선택하세요" description="왼쪽 목록에서 논문을 고르면 요약과 정보가 표시됩니다." />
      </Panel>
    );
  }

  const { summary, summary_status, projects, source_type, source_url, created_at } = paper;

  return (
    <Panel>
      {/* 헤더(고정) */}
      <div className="shrink-0 border-b border-t-border-2 p-4">
        <div className="text-t-16 font-bold leading-snug text-t-text">{paper.title}</div>
        <div className="mt-1 text-t-12 text-t-text-2">
          {paper.authors_full || paper.authors}
          {paper.year != null && ` · ${paper.year}`}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {source_url && (
            <a
              href={source_url}
              target="_blank"
              rel="noreferrer"
              className="text-t-12 font-medium text-accent hover:underline"
            >
              원문 보기 ↗
            </a>
          )}
          {projects.map((p) => (
            <Chip key={p.id} label={p.name} />
          ))}
        </div>
      </div>

      {/* 본문(subtle) */}
      <div className="flex-1 overflow-y-auto bg-t-bg-subtle p-4">
        {summary ? (
          <>
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-r-5 bg-accent-soft px-2 py-1 text-t-10.5 font-semibold text-accent">
              AI 요약
            </div>
            {SUMMARY_FIELDS.map(({ key, label }) => (
              <SummaryBlock key={key} label={label} body={summary[key]} />
            ))}
            <div className="mt-4 border-t border-t-border-2 pt-3 text-t-11 text-t-text-3">
              본문에서 텍스트를 선택하면 번역할 수 있어요.
            </div>
          </>
        ) : summary_status === "failed" ? (
          // D-3: 요약 실패 — 무채색 중심, amber는 아이콘에만. "논문은 안전"을 명시.
          <EmptyState
            icon={
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-t-warn-soft text-t-17 font-bold text-t-warn">
                !
              </div>
            }
            title="요약 생성에 실패했어요"
            description="네트워크나 LLM 응답 문제일 수 있어요. 논문은 저장돼 있으니 다시 시도해보세요."
            action={{
              label: "다시 시도",
              variant: "outline",
              onClick: () => onRegenerate?.(paper.id),
            }}
          />
        ) : (
          // D-2: pending·processing → 생성 중 스켈레톤
          <SummarizingBody />
        )}
      </div>

      {/* 메타 */}
      <div className="shrink-0 border-t border-t-border-2 p-4">
        <div className="flex items-center justify-between text-t-11.5 text-t-text-2">
          <span>{SOURCE_LABEL[source_type]}</span>
          <span className="truncate pl-2 text-t-text-3">{source_url ?? paper.pdf_path ?? paper.id}</span>
        </div>
        {projects.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {projects.map((p) => (
              <Chip key={p.id} label={p.name} />
            ))}
          </div>
        )}
        <div className="mt-2 text-t-11 text-t-text-3">수집일 {fmtDate(created_at)}</div>
      </div>
    </Panel>
  );
}
