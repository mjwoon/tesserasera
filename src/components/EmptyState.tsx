/**
 * EmptyState — 빈/무결과 화면의 중앙 자리표시.
 * 빈 라이브러리, 검색 0건, 빈 프로젝트 등에서 재사용.
 */

import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: { label: string; onClick: () => void; variant?: "accent" | "outline" };
}

const ACTION_CLASS: Record<"accent" | "outline", string> = {
  accent: "bg-accent text-white hover:brightness-95",
  outline: "border border-t-border text-accent hover:bg-t-chip",
};

export default function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 py-16 text-center">
      {icon && <div className="mb-3 text-t-text-3">{icon}</div>}
      <div className="text-t-14 font-semibold text-t-text">{title}</div>
      {description && (
        <div className="mt-1.5 max-w-xs text-t-12.5 leading-relaxed text-t-text-3">
          {description}
        </div>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className={`mt-4 rounded-r-8 px-4 py-2 text-t-12.5 font-semibold ${
            ACTION_CLASS[action.variant ?? "accent"]
          }`}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
