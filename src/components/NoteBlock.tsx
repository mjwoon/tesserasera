/**
 * NoteBlock — 프로젝트↔논문 연결의 단일 자유 메모(link.rationale).
 * 라벨("메모") + 텍스트. 값이 없으면 아무것도 렌더하지 않는다.
 */

interface NoteBlockProps {
  text: string | null;
}

export default function NoteBlock({ text }: NoteBlockProps) {
  if (!text) return null;
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="shrink-0 text-t-10 font-semibold uppercase tracking-[0.19px] text-t-text-3">
        메모
      </span>
      <span className="text-t-12 text-t-text-2">{text}</span>
    </div>
  );
}
