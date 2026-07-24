/**
 * Chip — 프로젝트 태그(경량).
 * 라이브러리 행·검색 결과·상세 패널에서 공유. 선택적으로 프로젝트 점 색을 표시.
 */

interface ChipProps {
  label: string;
  /** 프로젝트 점 색(있으면 앞에 dot 노출) */
  color?: string;
}

export default function Chip({ label, color }: ChipProps) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-r-5 bg-t-chip px-2 py-1 text-t-11 font-medium text-t-text-2">
      {color && (
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: color }}
        />
      )}
      {label}
    </span>
  );
}
