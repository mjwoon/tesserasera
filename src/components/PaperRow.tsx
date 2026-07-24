/**
 * PaperRow — 라이브러리·프로젝트가 공유하는 논문 행.
 *
 * - variant="library": 선택 하이라이트 + 프로젝트 칩 + 조용한 요약 상태 표식.
 * - variant="project": 단일 메모(NoteBlock) 노출.
 */

import type { PaperListItem, Status } from "../types";
import Chip from "./Chip";
import NoteBlock from "./NoteBlock";

interface PaperRowProps {
  paper: PaperListItem;
  variant: "library" | "project";
  selected?: boolean;
  onClick?: () => void;
  /** project variant에서 연결 메모(link.rationale) */
  note?: string | null;
}

const SOURCE_LABEL: Record<PaperListItem["source_type"], string> = {
  arxiv: "arXiv",
  pdf: "PDF",
};

/** 요약 상태 표식 — done은 표시하지 않고, 진행/실패만 조용히 노출 */
function SummaryStatusTag({ status }: { status: Status }) {
  if (status === "processing") {
    return <span className="shrink-0 text-t-11 text-t-text-3">요약 생성 중…</span>;
  }
  if (status === "failed") {
    return <span className="shrink-0 text-t-11 text-amber-600">요약 실패</span>;
  }
  return null;
}

export default function PaperRow({
  paper,
  variant,
  selected = false,
  onClick,
  note,
}: PaperRowProps) {
  const { title, authors, year, source_type, projects, summary_status } = paper;
  const clickable = variant === "library";

  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onClick}
      className={[
        "border-b border-t-border-2 px-3 py-2.5",
        clickable ? "cursor-pointer" : "",
        selected ? "bg-accent-soft" : clickable ? "hover:bg-t-bg-subtle" : "",
      ].join(" ")}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-t-13.5 font-semibold text-t-text">{title}</div>
          <div className="mt-0.5 text-t-11.5 text-t-text-3">
            {authors}
            {year != null && ` · ${year}`} · {SOURCE_LABEL[source_type]}
          </div>
          {variant === "project" && (
            <div className="mt-1">
              <NoteBlock text={note ?? null} />
            </div>
          )}
        </div>
        {variant === "library" && (
          <SummaryStatusTag status={summary_status} />
        )}
      </div>

      {variant === "library" && projects.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {projects.map((p) => (
            <Chip key={p.id} label={p.name} />
          ))}
        </div>
      )}
    </div>
  );
}
