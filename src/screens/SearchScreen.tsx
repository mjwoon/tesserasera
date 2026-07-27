/**
 * SearchScreen — 명세 G. SearchTop(검색바 + 하이브리드 메타) + 결과 리스트.
 * 결과 행 = rank·title·author·{!top && WhyBlock}·ScoreBar·project chip. 1위 accent.
 * mock에선 쿼리 입력은 표시용이고 결과는 고정(디바운스·실검색은 Phase D).
 */

import type { SearchResponse } from "../types";
import Chip from "../components/Chip";
import EmptyState from "../components/EmptyState";
import ScoreBar from "../components/ScoreBar";
import Skeleton from "../components/Skeleton";
import WhyBlock from "../components/WhyBlock";

interface SearchScreenProps {
  data: SearchResponse;
  /** D5: 검색어(App이 소유·디바운스). controlled. */
  query: string;
  onQueryChange: (q: string) => void;
  /** D-5: 검색 로딩 스켈레톤 */
  loading?: boolean;
  /** D3: 검색 실패 → 에러 + 재시도 */
  error?: boolean;
  onRetry?: () => void;
}

/** D-4: 돋보기 아이콘(56×56, chip 배경) */
function SearchIcon() {
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-r-14 bg-t-chip">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-t-text-3">
        <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export default function SearchScreen({
  data,
  query,
  onQueryChange,
  loading = false,
  error = false,
  onRetry,
}: SearchScreenProps) {
  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-t-border px-5 py-3.5">
        <div className="flex items-center gap-2 rounded-r-8 border border-t-border bg-t-bg px-3 py-2">
          <span className="text-t-13 text-t-text-3">⌕</span>
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="자연어로 검색…"
            className="w-full bg-transparent text-t-13 text-t-text outline-none placeholder:text-t-text-3"
          />
        </div>
        <div className="mt-2 flex items-center gap-2 text-t-11.5 text-t-text-3">
          <span>의미 + 키워드 하이브리드 검색</span>
          <span className="h-2.5 w-px bg-t-border" />
          {loading ? (
            <span className="inline-flex items-center gap-1.5 text-accent">
              <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-accent border-t-transparent" />
              검색 중…
            </span>
          ) : (
            <span>{data.total}개 결과</span>
          )}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <Skeleton variant="search-result" count={3} />
        ) : error ? (
          <EmptyState
            title="검색에 실패했어요"
            description="네트워크 문제일 수 있어요. 잠시 후 다시 시도해보세요."
            action={onRetry ? { label: "다시 시도", variant: "outline", onClick: onRetry } : undefined}
          />
        ) : data.results.length > 0 ? (
          data.results.map((r) => {
            const top = r.rank === 1;
            return (
              <div
                key={r.paper_id}
                className={`flex items-start gap-3 border-b border-t-border-2 px-5 py-3 ${
                  top ? "bg-accent-soft/40" : ""
                }`}
              >
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-t-11 font-semibold ${
                    top ? "bg-accent text-white" : "bg-t-chip text-t-text-3"
                  }`}
                >
                  {r.rank}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-t-13.5 font-semibold text-t-text">{r.title}</div>
                  <div className="mt-0.5 text-t-11.5 text-t-text-3">
                    {r.authors}
                    {r.year != null && ` · ${r.year}`}
                  </div>
                  {!top && (
                    <div className="mt-1.5">
                      <WhyBlock text={r.why} />
                    </div>
                  )}
                  {r.project && (
                    <div className="mt-1.5">
                      <Chip label={r.project.name} />
                    </div>
                  )}
                </div>
                <div className="shrink-0 pt-0.5">
                  <ScoreBar score={r.score} top={top} />
                </div>
              </div>
            );
          })
        ) : (
          <EmptyState
            icon={<SearchIcon />}
            title="검색 결과가 없어요"
            description="다른 키워드로 검색하거나, 라이브러리에 논문을 더 추가해보세요."
          />
        )}
      </div>
    </div>
  );
}
