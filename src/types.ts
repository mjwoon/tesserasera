/**
 * Tesserasera — 도메인 타입
 *
 * 정답지는 `docs/데이터모델.md`·`docs/API명세.md`다(엔진 HTTP 계약).
 * TesseraseraApp.jsx(참조 UI)의 camelCase mock 타입은 베끼지 않는다 —
 * 필드명은 API 응답 그대로 snake_case로 맞춘다.
 */

/* ── enum류 ─────────────────────────────────────────────────────────────── */

/** 비동기 상태(요약·임베딩). 데이터모델 §4.2 */
export type Status = "pending" | "processing" | "done" | "failed";

/** 수집 경로. 데이터모델 §3.1 */
export type SourceType = "arxiv" | "pdf";

/** 검색 임베딩 대표 청크의 출처. 데이터모델 §2 */
export type EmbedSource = "abstract" | "first_chunk";

/* ── 값 타입 ────────────────────────────────────────────────────────────── */

/** 논문에 붙은 프로젝트 태그(표시용 경량 ref). API명세 §2 */
export interface ProjectRef {
  id: string;
  name: string;
}

/**
 * 구조화 요약 JSON. 데이터모델 §4.1 / Figma 4블록과 1:1.
 * `model`·`generated_at`은 데이터로만 보관(UI는 "AI 요약" 배지만 노출).
 */
export interface Summary {
  tldr: string;
  contribution: string;
  method: string;
  results: string;
  model: string;
  generated_at: string;
}

/* ── 엔티티 ─────────────────────────────────────────────────────────────── */

/** 논문 상세. API명세 §2 Paper / GET /papers/{id} */
export interface Paper {
  id: string;
  source_type: SourceType;
  source_url?: string | null;
  pdf_path?: string | null;
  title: string;
  authors: string;
  authors_full?: string | null;
  year?: number | null;
  abstract?: string | null;
  /** 미생성·실패 시 null */
  summary: Summary | null;
  summary_status: Status;
  embed_status: Status;
  embed_source?: EmbedSource | null;
  /** 연결된 프로젝트(표시용) */
  projects: ProjectRef[];
  created_at: string;
  updated_at: string;
}

/**
 * 목록용 경량 논문. API명세 §2 PaperListItem.
 * abstract·summary 본문은 제외하고 상태·태그만 포함.
 */
export interface PaperListItem {
  id: string;
  source_type: SourceType;
  title: string;
  authors: string;
  year?: number | null;
  projects: ProjectRef[];
  summary_status: Status;
  embed_status: Status;
  created_at: string;
}

/** 검색 결과 1건. API명세 §2 SearchResult */
export interface SearchResult {
  rank: number;
  paper_id: string;
  title: string;
  authors: string;
  year?: number | null;
  /**
   * 이미 라이브러리에 있고 프로젝트에 연결됐다면 그 태그(검색 카드는 칩 하나만 — 디자인 밀도).
   * NOTE: API명세 §2의 SearchResult는 `projects:[]`(배열)이라 불일치가 있음.
   * Phase D에서 엔진 응답이 배열이면 `results[].projects[0]`로 매핑해 이 단수 필드에 채운다.
   */
  project?: ProjectRef | null;
  score: number;
  /** "왜 떴는지" 근거 */
  why: string;
}

/** 자동 분류 추천(일시 계산·미저장). API명세 §2 Classification */
export interface Classification {
  project_id: string;
  name: string;
  score: number;
  recommended: boolean;
}

/** 연구 주제. API명세 §2 Project (id는 UUID, 데이터모델 §7-1) */
export interface Project {
  id: string;
  name: string;
  description?: string;
  color?: string;
  /** 연결된 논문 수 */
  count: number;
}

/**
 * 논문↔프로젝트 연결. API명세 §2 Link.
 * MVP UI는 단일 자유 메모를 `rationale`에 저장한다.
 * `relevance_section`은 스키마 예약 필드로 optional, UI 미사용.
 */
export interface Link {
  id: number;
  paper_id: string;
  project_id: string;
  rationale: string | null;
  relevance_section?: string | null;
  created_at: string;
}

/** 프로젝트 추천 배너 후보. API명세 §2 RelatedCandidate */
export interface RelatedCandidate {
  paper_id: string;
  title: string;
  authors: string;
  year?: number | null;
  sim: number;
}

/* ── 응답 envelope ─────────────────────────────────────────────────────── */

/** POST /search — API명세 §3.4 */
export interface SearchResponse {
  query: string;
  total: number;
  results: SearchResult[];
}

/**
 * POST /papers/ingest — API명세 §3.2. 202(신규) 또는 200(중복 dedup).
 * 요약·임베딩은 백그라운드 → `GET /papers/{id}` 폴링, 분류는 `GET /classification`으로 별도.
 * (구 `{paper, classifications}` 형태는 D4에서 실제 계약으로 교체.)
 */
export interface IngestResponse {
  paper: Paper;
  duplicate: boolean;
}

/** GET /papers/{id}/classification — API명세 §3.5 */
export interface ClassificationResponse {
  ready: boolean;
  classifications: Classification[];
}

/** GET /projects/{id} — API명세 §3.6 */
export interface ProjectDetail {
  project: Project;
  recommendations: RelatedCandidate[];
  papers: (PaperListItem & { link: Link })[];
}

/* ── 시스템 ─────────────────────────────────────────────────────────────── */

/** 모델 준비 단계. B5에서 추가된 필드(스플래시·재시도 흐름에서 사용) */
export type ModelStatus =
  | "idle"
  | "checking"
  | "downloading"
  | "loading"
  | "ready"
  | "error";

/** GET /health — API명세 §3.1 (+ model_status, B5) */
export interface Health {
  status: string;
  real_model: boolean;
  llm_provider: string;
  model_status: ModelStatus;
}
