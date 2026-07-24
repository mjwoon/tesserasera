/**
 * Skeleton — 로딩 자리표시(Phase D 로딩 상태용).
 * 각 variant가 실제 레이아웃의 골격을 animate-pulse로 모사한다.
 */

interface SkeletonProps {
  variant: "paper-row" | "detail" | "search-result" | "rec-card" | "summary-block";
  /** 반복 개수(기본 1) */
  count?: number;
}

/** 회색 바 한 줄 */
function Bar({ className = "" }: { className?: string }) {
  return <div className={`rounded-r-3 bg-t-chip ${className}`} />;
}

function Unit({ variant }: { variant: SkeletonProps["variant"] }) {
  switch (variant) {
    case "paper-row":
      return (
        <div className="border-b border-t-border-2 px-3 py-2.5">
          <Bar className="h-3.5 w-3/4" />
          <Bar className="mt-2 h-2.5 w-1/2" />
        </div>
      );
    case "search-result":
      return (
        <div className="flex items-start gap-3 border-b border-t-border-2 px-3 py-3">
          <Bar className="h-5 w-5 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <Bar className="h-3.5 w-4/5" />
            <Bar className="mt-2 h-2.5 w-1/2" />
            <Bar className="mt-2 h-2.5 w-2/3" />
          </div>
          <Bar className="h-3 w-24 shrink-0" />
        </div>
      );
    case "rec-card":
      return (
        <div className="w-64 shrink-0 rounded-r-8 border border-t-border-2 p-3">
          <Bar className="h-3.5 w-full" />
          <Bar className="mt-2 h-2.5 w-2/3" />
          <Bar className="mt-4 h-3 w-1/2" />
        </div>
      );
    case "summary-block":
      // D-2: 요약 블록 자리 — 라벨 짧은 바(진한 회색) + 본문 2~3줄 가변 바(연한 회색)
      return (
        <div className="mb-5 last:mb-0">
          <div className="h-2.5 w-16 rounded-r-2 bg-t-border" />
          <div className="mt-2.5 space-y-2">
            <div className="h-2.5 w-full rounded-r-2 bg-t-border-2" />
            <div className="h-2.5 w-11/12 rounded-r-2 bg-t-border-2" />
            <div className="h-2.5 w-3/4 rounded-r-2 bg-t-border-2" />
          </div>
        </div>
      );
    case "detail":
      return (
        <div className="p-4">
          <Bar className="h-5 w-4/5" />
          <Bar className="mt-2 h-3 w-1/2" />
          <div className="mt-5 space-y-3">
            <Bar className="h-3 w-24" />
            <Bar className="h-2.5 w-full" />
            <Bar className="h-2.5 w-11/12" />
            <Bar className="h-2.5 w-3/4" />
          </div>
        </div>
      );
  }
}

export default function Skeleton({ variant, count = 1 }: SkeletonProps) {
  return (
    <div className="animate-pulse" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <Unit key={i} variant={variant} />
      ))}
    </div>
  );
}
