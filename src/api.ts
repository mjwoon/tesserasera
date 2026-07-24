/**
 * 엔진 클라이언트 / 데이터 소스.
 *
 * C3(mock): 아래 셀렉터가 `mock/fixtures`를 동기로 반환한다.
 * Phase D: `effectiveMock`이 false면 `127.0.0.1:{PORT}` 엔진을 async fetch로 호출하도록
 * 각 셀렉터에 실제 분기를 채운다(현재는 // TODO).
 */

import * as fixtures from "./mock/fixtures";
import type {
  Health,
  IngestResponse,
  Paper,
  PaperListItem,
  Project,
  ProjectDetail,
  SearchResponse,
} from "./types";

export const USE_MOCK = true;

/** Tauri 웹뷰 여부(브라우저 단독 dev면 false → mock 유지). 참조 구현 규약 미러링. */
export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const effectiveMock = USE_MOCK && !isTauri;

/** mock 헬스: 스플래시·EngineBadge가 쓰는 준비 완료 상태 */
const MOCK_HEALTH: Health = {
  status: "ok",
  real_model: true,
  llm_provider: "cloud",
  model_status: "ready",
};

/* ── mock 셀렉터 (C3) ──────────────────────────────────────────────────── */

export function getHealth(): Health {
  // TODO Phase D: GET /health
  return MOCK_HEALTH;
}

export function getProjects(): Project[] {
  // TODO Phase D: GET /projects
  return fixtures.projects;
}

export function getPapers(projectId?: string): PaperListItem[] {
  // TODO Phase D: GET /papers?project_id=
  if (!projectId) return fixtures.papers;
  return fixtures.papers.filter((p) => p.projects.some((pr) => pr.id === projectId));
}

export function getPaper(id: string): Paper | null {
  // TODO Phase D: GET /papers/{id}
  return fixtures.paperDetails[id] ?? null;
}

export function search(_query: string): SearchResponse {
  // TODO Phase D: POST /search (디바운스·실검색). mock은 쿼리 무관 고정 결과.
  return fixtures.search;
}

export function ingest(_input: string): IngestResponse {
  // TODO Phase D: POST /papers/ingest
  return fixtures.ingest;
}

export function getProjectDetail(id: string): ProjectDetail | null {
  // TODO Phase D: GET /projects/{id}
  return fixtures.projectDetail[id] ?? null;
}
