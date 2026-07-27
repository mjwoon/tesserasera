/**
 * LibraryScreen — 명세 B. 리스트(flex-1) + 상세 패널(440 고정).
 * 행 선택은 App 셸이 관리(selectedId)하고, 상세 데이터는 props로 받는다.
 */

import type { Paper, PaperListItem } from "../types";
import EmptyState from "../components/EmptyState";
import PaperDetail from "../components/PaperDetail";
import PaperRow from "../components/PaperRow";
import Skeleton from "../components/Skeleton";

interface LibraryScreenProps {
  papers: PaperListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  selectedPaper: Paper | null;
  /** D-1: 첫 실행 온보딩 — 논문 추가 모달 열기 */
  onAdd: () => void;
  /** D-5: 목록 로딩 스켈레톤(Phase D에서 실제 로딩과 연결) */
  loading?: boolean;
  /** D3: 상세 패널 로딩/에러 */
  detailLoading?: boolean;
  detailError?: boolean;
  onRetryDetail?: () => void;
}

/** D-1: 문서 아이콘(64×64, chip 배경, radius 16) */
function DocIcon() {
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-r-14 bg-t-chip">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" className="text-t-text-3">
        <path
          d="M6 3h8l4 4v14a0 0 0 0 1 0 0H6a0 0 0 0 1 0 0V3z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M14 3v4h4M8.5 12h7M8.5 15.5h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export default function LibraryScreen({
  papers,
  selectedId,
  onSelect,
  selectedPaper,
  onAdd,
  loading = false,
  detailLoading = false,
  detailError = false,
  onRetryDetail,
}: LibraryScreenProps) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-t-border px-5 py-3.5">
        <div className="flex items-baseline gap-2">
          <h1 className="text-t-17 font-bold tracking-[-0.19px] text-t-text">라이브러리</h1>
          {!loading && <span className="text-t-12.5 text-t-text-3">{papers.length}편</span>}
        </div>
        <div className="text-t-12 text-t-text-2">최근 추가순</div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {loading ? (
            <Skeleton variant="paper-row" count={6} />
          ) : papers.length > 0 ? (
            papers.map((p) => (
              <PaperRow
                key={p.id}
                paper={p}
                variant="library"
                selected={p.id === selectedId}
                onClick={() => onSelect(p.id)}
              />
            ))
          ) : (
            <EmptyState
              icon={<DocIcon />}
              title="아직 논문이 없어요"
              description="arXiv ID나 PDF로 첫 논문을 추가하면 AI가 요약하고 자동으로 정리해줘요."
              action={{ label: "+ 논문 추가", onClick: onAdd }}
            />
          )}
        </div>

        <PaperDetail
          paper={selectedPaper}
          loading={detailLoading}
          error={detailError}
          onRetry={onRetryDetail}
        />
      </div>
    </div>
  );
}
