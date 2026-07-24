/**
 * RecCard — 프로젝트 추천 배너의 후보 카드(UC-10).
 * 제목·메타·유사도 + [나중에]/[+ 추가] 액션.
 */

import type { RelatedCandidate } from "../types";

interface RecCardProps {
  candidate: RelatedCandidate;
  onAdd?: () => void;
  onSkip?: () => void;
}

export default function RecCard({ candidate, onAdd, onSkip }: RecCardProps) {
  const { title, authors, year, sim } = candidate;
  return (
    <div className="flex w-64 shrink-0 flex-col gap-2 rounded-r-8 border border-t-border-2 bg-t-bg p-3">
      <div className="line-clamp-2 text-t-12.5 font-semibold leading-snug text-t-text">
        {title}
      </div>
      <div className="text-t-11 text-t-text-3">
        {authors}
        {year != null && ` · ${year}`}
      </div>
      <div className="mt-auto flex items-center justify-between pt-1">
        <div className="flex items-baseline gap-1">
          <span className="text-t-10 uppercase tracking-[0.19px] text-t-text-3">유사도</span>
          <span className="text-t-12 font-semibold tabular-nums text-t-text-2">
            {sim.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-r-5 px-2 py-1 text-t-11 font-medium text-t-text-3 hover:bg-t-chip"
          >
            나중에
          </button>
          <button
            type="button"
            onClick={onAdd}
            className="rounded-r-5 bg-accent-soft px-2 py-1 text-t-11 font-semibold text-accent hover:brightness-95"
          >
            + 추가
          </button>
        </div>
      </div>
    </div>
  );
}
