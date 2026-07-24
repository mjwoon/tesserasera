/**
 * SummaryBlock — 상세 패널의 요약 한 블록(라벨 + 본문).
 * 4블록(TL;DR / 핵심 기여 / 방법 / 결과·한계) 매핑은 상세 화면이 담당하고,
 * 이 컴포넌트는 라벨/본문만 그린다.
 */

interface SummaryBlockProps {
  label: string;
  body: string;
}

export default function SummaryBlock({ label, body }: SummaryBlockProps) {
  return (
    <div className="mb-3.5 last:mb-0">
      <div className="mb-1 text-t-10.5 font-semibold uppercase tracking-[0.42px] text-t-label">
        {label}
      </div>
      <div className="text-t-13 leading-relaxed text-t-text">{body}</div>
    </div>
  );
}
