/**
 * WhyBlock — 검색 결과의 "왜 떴는지" 근거.
 * 라벨("왜") + 텍스트. 항상 1줄 clamp(+…).
 *
 * NOTE: 검색 1위는 이 블록을 아예 렌더하지 않는다(숨김). 그 판단은 SearchScreen이
 * `{!top && <WhyBlock … />}`로 처리한다 — 여기서 clamp를 해제하지 않는다.
 *
 * 명세 "호버 시 전체 근거"는 MVP에선 `title` 속성(브라우저 툴팁)으로 충족.
 */

interface WhyBlockProps {
  text: string;
}

export default function WhyBlock({ text }: WhyBlockProps) {
  return (
    <div className="flex items-baseline gap-1.5" title={text}>
      <span className="shrink-0 text-t-10 font-semibold uppercase tracking-[0.19px] text-t-text-3">
        왜
      </span>
      <span className="truncate text-t-12 text-t-text-2">{text}</span>
    </div>
  );
}
