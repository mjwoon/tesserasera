/**
 * ProjectScreen — 명세 F. 헤더(name·편수·설명·설명편집) + RecCard 배너 + 관계 리스트.
 * 관계 리스트는 PaperRow(project variant)로 단일 메모(link.rationale)를 노출.
 * 설명 편집은 C3에선 로컬 state만(미저장) — 실제 PATCH는 Phase D.
 */

import { useState } from "react";
import type { ProjectDetail } from "../types";
import PaperRow from "../components/PaperRow";
import RecCard from "../components/RecCard";

interface ProjectScreenProps {
  detail: ProjectDetail;
}

export default function ProjectScreen({ detail }: ProjectScreenProps) {
  const { project, recommendations, papers } = detail;
  const [editing, setEditing] = useState(false);
  const [desc, setDesc] = useState(project.description ?? "");

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-t-border px-5 py-4">
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-3 shrink-0 rounded-r-3"
            style={{ background: project.color ?? "#c7cad1" }}
          />
          <h1 className="text-t-17 font-bold tracking-[-0.19px] text-t-text">{project.name}</h1>
          <span className="text-t-12.5 text-t-text-3">{project.count}편</span>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="ml-auto rounded-r-5 px-2 py-1 text-t-11.5 font-medium text-t-text-2 hover:bg-t-chip"
          >
            {editing ? "완료" : "설명 편집"}
          </button>
        </div>
        {editing ? (
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            rows={2}
            className="mt-2 w-full resize-none rounded-r-6 border border-t-border bg-t-bg px-2.5 py-2 text-t-12.5 text-t-text outline-none focus:border-accent"
            placeholder="이 프로젝트의 의미 기준을 적어 두면 분류·추천이 좋아집니다."
          />
        ) : (
          desc && <p className="mt-2 max-w-2xl text-t-12.5 leading-relaxed text-t-text-2">{desc}</p>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {recommendations.length > 0 && (
          <section className="mb-6 rounded-r-10 border border-t-border-2 bg-t-bg-subtle p-4">
            <div className="mb-3 flex items-center gap-2">
              <b className="text-t-13 font-semibold text-t-text">이 프로젝트에 추가할 만한 논문</b>
              <span className="rounded-r-5 bg-accent-soft px-2 py-0.5 text-t-10 font-semibold text-accent">
                AI 추천
              </span>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {recommendations.map((c) => (
                <RecCard key={c.paper_id} candidate={c} />
              ))}
            </div>
          </section>
        )}

        <div className="mb-2 text-t-10.5 font-semibold uppercase tracking-[0.33px] text-t-text-3">
          이 프로젝트의 논문
        </div>
        <div className="overflow-hidden rounded-r-8 border border-t-border-2">
          {papers.map((p) => (
            <PaperRow key={p.id} paper={p} variant="project" note={p.link.rationale} />
          ))}
        </div>
      </div>
    </div>
  );
}
