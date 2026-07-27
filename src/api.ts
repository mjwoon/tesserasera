/**
 * 엔진 클라이언트 / 데이터 소스.
 *
 * 브라우저 단독 dev(`effectiveMock`)면 `mock/fixtures`를 Promise로 반환하고,
 * Tauri 웹뷰면 `127.0.0.1:{PORT}` 엔진을 `engineFetch`로 호출한다(아키텍처 A1).
 *
 * 토큰은 `engineCfg`(이 모듈 클로저)에만 살며 `engineFetch` 내부에서만 헤더로 쓰인다 —
 * console·에러·DOM·React state에 절대 노출하지 않는다(안전명세 S2).
 *
 * Phase D1: 읽기 경로(health·projects·papers·paper·search·projectDetail) 실연결.
 * ingest/link/classification(쓰기·모달 흐름)은 D4에서. translate·config·CRUD는 Phase E~.
 */

import * as fixtures from "./mock/fixtures";
import type {
  ClassificationResponse,
  Health,
  IngestResponse,
  Link,
  Paper,
  PaperListItem,
  Project,
  ProjectDetail,
  SearchResponse,
  SearchResult,
} from "./types";

export const USE_MOCK = true;

/** Tauri 웹뷰 여부(브라우저 단독 dev면 false → mock 유지). */
export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const effectiveMock = USE_MOCK && !isTauri;

/* ── 엔진 설정·전송 ─────────────────────────────────────────────────────── */

/** baseUrl·token은 여기(클로저)에만. 부트(D2)에서 get_engine_info로 주입. */
const engineCfg: { baseUrl: string | null; token: string | null } = {
  baseUrl: null,
  token: null,
};

/** 부트가 Rust `get_engine_info` 결과로 1회 호출. */
export function configureEngine(baseUrl: string, token: string): void {
  engineCfg.baseUrl = baseUrl;
  engineCfg.token = token;
}

/** 엔진 에러 envelope({error:{code,message,retryable}})를 타입화한 예외. */
export class EngineError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

async function engineFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  if (!engineCfg.baseUrl) throw new Error("engine not configured");
  const headers: Record<string, string> = {
    ...((opts.headers as Record<string, string>) ?? {}),
  };
  if (engineCfg.token) headers["X-Engine-Token"] = engineCfg.token;
  return fetch(`${engineCfg.baseUrl}${path}`, { ...opts, headers });
}

/** 2xx면 JSON 파싱, 아니면 엔진 에러 envelope를 EngineError로 던진다. */
async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let code = "UNKNOWN";
    let message = res.statusText || `HTTP ${res.status}`;
    let retryable = false;
    try {
      const body = await res.json();
      if (body?.error) {
        code = body.error.code ?? code;
        message = body.error.message ?? message;
        retryable = Boolean(body.error.retryable);
      }
    } catch {
      /* 비-JSON 에러 응답 — 상태 텍스트 유지 */
    }
    throw new EngineError(res.status, code, message, retryable);
  }
  return (await res.json()) as T;
}

/** 화면 표기용 에러 메시지(토큰·민감정보 미포함 보장 — EngineError.message는 엔진 문구). */
export function engineErrorMessage(e: unknown): string {
  if (e instanceof EngineError) return e.message;
  return "엔진에 연결할 수 없습니다.";
}

/* ── mock 헬스 ─────────────────────────────────────────────────────────── */

const MOCK_HEALTH: Health = {
  status: "ok",
  real_model: true,
  llm_provider: "cloud",
  model_status: "ready",
};

/* ── 읽기 셀렉터 (D1: mock ↔ 실제 엔진) ──────────────────────────────────── */

export async function getHealth(): Promise<Health> {
  if (effectiveMock) return MOCK_HEALTH;
  return jsonOrThrow<Health>(await engineFetch("/health"));
}

/** 모델 준비 실패 후 재시도 트리거(부트 D2). 엔진 미준비면 조용히 무시. */
export async function retryModel(): Promise<void> {
  if (effectiveMock) return;
  try {
    await engineFetch("/model/retry", { method: "POST" });
  } catch {
    /* 부트 재폴링이 상태를 다시 읽으므로 여기선 무시 */
  }
}

export async function getProjects(): Promise<Project[]> {
  if (effectiveMock) return fixtures.projects;
  return jsonOrThrow<Project[]>(await engineFetch("/projects"));
}

export async function getPapers(projectId?: string): Promise<PaperListItem[]> {
  if (effectiveMock) {
    if (!projectId) return fixtures.papers;
    return fixtures.papers.filter((p) => p.projects.some((pr) => pr.id === projectId));
  }
  const q = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
  return jsonOrThrow<PaperListItem[]>(await engineFetch(`/papers${q}`));
}

export async function getPaper(id: string): Promise<Paper | null> {
  if (effectiveMock) return fixtures.paperDetails[id] ?? null;
  try {
    return await jsonOrThrow<Paper>(await engineFetch(`/papers/${encodeURIComponent(id)}`));
  } catch (e) {
    if (e instanceof EngineError && e.status === 404) return null;
    throw e;
  }
}

/**
 * SearchResult.project 단수 매핑: 엔진이 연결 프로젝트를 `projects:[]`(배열)로 주면
 * 검색 카드는 칩 하나만 쓰므로 `projects[0]`을 단수 `project`에 채운다(types.ts NOTE).
 */
function mapSearchResult(raw: SearchResult & { projects?: { id: string; name: string }[] }): SearchResult {
  const project = raw.project ?? raw.projects?.[0] ?? null;
  return {
    rank: raw.rank,
    paper_id: raw.paper_id,
    title: raw.title,
    authors: raw.authors,
    year: raw.year,
    project,
    score: raw.score,
    why: raw.why,
  };
}

export async function search(query: string): Promise<SearchResponse> {
  if (effectiveMock) return fixtures.search;
  const raw = await jsonOrThrow<SearchResponse & { results: (SearchResult & { projects?: { id: string; name: string }[] })[] }>(
    await engineFetch("/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit: 20 }),
    }),
  );
  return { ...raw, results: raw.results.map(mapSearchResult) };
}

export async function getProjectDetail(id: string): Promise<ProjectDetail | null> {
  if (effectiveMock) return fixtures.projectDetail[id] ?? null;
  try {
    return await jsonOrThrow<ProjectDetail>(await engineFetch(`/projects/${encodeURIComponent(id)}`));
  } catch (e) {
    if (e instanceof EngineError && e.status === 404) return null;
    throw e;
  }
}

/**
 * arXiv 수집 — 202(신규) 또는 200(중복). 요약·임베딩은 백그라운드 →
 * 호출부(모달)가 getPaper로 폴링하고 embed done 시 getClassification을 부른다.
 */
export async function ingest(input: string): Promise<IngestResponse> {
  if (effectiveMock) return fixtures.ingest;
  return jsonOrThrow<IngestResponse>(
    await engineFetch("/papers/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ arxiv_id: input }),
    }),
  );
}

/** 임베딩 기반 프로젝트 추천(embed done 전이면 ready:false). */
export async function getClassification(id: string): Promise<ClassificationResponse> {
  if (effectiveMock) return fixtures.classification;
  return jsonOrThrow<ClassificationResponse>(
    await engineFetch(`/papers/${encodeURIComponent(id)}/classification`),
  );
}

/** 논문↔프로젝트 연결(분류 확정). MVP UI는 단일 메모=rationale(모달에선 생략). */
export async function linkPaper(
  paperId: string,
  projectId: string,
  rationale?: string,
): Promise<Link> {
  if (effectiveMock) return fixtures.makeLink(paperId, projectId, rationale ?? null);
  return jsonOrThrow<Link>(
    await engineFetch(`/papers/${encodeURIComponent(paperId)}/link`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId, rationale }),
    }),
  );
}
