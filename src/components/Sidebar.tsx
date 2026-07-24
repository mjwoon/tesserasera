/**
 * Sidebar — 좌측 고정 셸(240px). nav + PROJECTS 목록 + EngineBadge + 논문 추가.
 */

import type { Health, Project } from "../types";
import EngineBadge from "./EngineBadge";

export type View = "search" | "library" | "project";

interface SidebarProps {
  view: View;
  projectId: string | null;
  projects: Project[];
  onNav: (view: View) => void;
  onProject: (projectId: string) => void;
  onAdd: () => void;
  health: Health | null;
}

const NAV: { key: View; label: string }[] = [
  { key: "search", label: "검색" },
  { key: "library", label: "라이브러리" },
  { key: "project", label: "프로젝트" },
];

export default function Sidebar({
  view,
  projectId,
  projects,
  onNav,
  onProject,
  onAdd,
  health,
}: SidebarProps) {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-t-border bg-t-bg-subtle p-3">
      <div className="mb-4 flex items-center gap-2 px-1 pt-1">
        <div className="flex h-5 w-5 items-center justify-center gap-0.5">
          <span className="h-3 w-1.5 rounded-r-2 bg-accent" />
          <span className="h-3 w-1.5 rounded-r-2 bg-t-score-gray" />
        </div>
        <span className="text-t-15 font-bold tracking-[-0.15px] text-t-text">Tesserasera</span>
      </div>

      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => onNav(key)}
            className={`rounded-r-6 px-2.5 py-2 text-left text-t-13 font-medium ${
              view === key
                ? "bg-accent-soft text-accent"
                : "text-t-text-2 hover:bg-t-chip"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="mb-1.5 mt-5 px-2.5 text-t-10 font-semibold uppercase tracking-[0.63px] text-t-text-3">
        Projects
      </div>
      <div className="flex flex-col gap-0.5">
        {projects.length === 0 && (
          <div className="px-2.5 py-1 text-t-12 text-t-score-gray">아직 프로젝트가 없어요</div>
        )}
        {projects.map((p) => {
          const active = view === "project" && projectId === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onProject(p.id)}
              className={`flex items-center justify-between gap-2 rounded-r-6 px-2.5 py-1.5 text-left ${
                active ? "bg-accent-soft" : "hover:bg-t-chip"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: p.color ?? "#c7cad1" }}
                />
                <span
                  className={`truncate text-t-12.5 ${
                    active ? "font-semibold text-accent" : "text-t-text-2"
                  }`}
                >
                  {p.name}
                </span>
              </span>
              <span className="shrink-0 text-t-11 tabular-nums text-t-text-3">{p.count}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1" />

      <EngineBadge health={health} />
      <button
        type="button"
        onClick={onAdd}
        className="rounded-r-8 bg-accent py-2.5 text-t-13 font-semibold text-white hover:brightness-95"
      >
        + &nbsp;논문 추가
      </button>
    </aside>
  );
}
