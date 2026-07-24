/**
 * ScoreBar — 검색 결과 점수 바.
 * 폭 = score * 96px. 1위(top)만 accent 채움, 2위↓는 t-score-gray(muted).
 */

interface ScoreBarProps {
  score: number;
  /** 검색 1위 → accent 강조 */
  top?: boolean;
  /** score.toFixed(2) 값 노출(기본 true) */
  showValue?: boolean;
}

/** 트랙 폭 상수. 디자인 명세: score * 96px */
const SCORE_WIDTH = 96;

export default function ScoreBar({ score, top = false, showValue = true }: ScoreBarProps) {
  return (
    <div className="flex flex-col items-end gap-1">
      {showValue && (
        <div
          className={`text-t-12 font-semibold tabular-nums ${
            top ? "text-accent" : "text-t-text-2"
          }`}
        >
          {score.toFixed(2)}
        </div>
      )}
      <div
        className="h-1 overflow-hidden rounded-r-2 bg-t-border-2"
        style={{ width: SCORE_WIDTH }}
      >
        <div
          className={`h-full rounded-r-2 ${top ? "bg-accent" : "bg-t-score-gray"}`}
          style={{ width: Math.max(0, Math.min(1, score)) * SCORE_WIDTH }}
        />
      </div>
    </div>
  );
}
