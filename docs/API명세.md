# Tesserasera — API 명세 (v0.1)

> 엔진(FastAPI) HTTP 계약. 유스케이스·데이터 모델·아키텍처에서 정방향 도출.
> React가 `127.0.0.1:{PORT}`로 직접 호출(아키텍처 A1). 화면 역산 4개에서 대폭 확장됨(예상대로).

---

## 1. 규약

- **Base URL**: `http://127.0.0.1:{PORT}` — 포트는 Rust가 런타임 발급, React에 주입(아키텍처 A1).
- **인증**: 모든 요청에 `X-Engine-Token: {token}` 헤더 필수. 누락·불일치 → `401`.
- **Content-Type**: 요청/응답 `application/json; charset=utf-8`. 단 PDF 업로드는 `multipart/form-data`.
- **타임스탬프**: ISO8601(UTC). **ID**: arXiv는 arXiv ID, 그 외 UUID(데이터 모델 §7).
- **에러 포맷**(전 엔드포인트 공통):
```json
{ "error": { "code": "ARXIV_UNREACHABLE", "message": "설명", "retryable": true } }
```

**상태 코드**

| 코드 | 사용 |
|---|---|
| 200 | 조회·수정 성공, 중복 수집(기존 반환) |
| 201 | 리소스 생성(프로젝트·링크) |
| 202 | 수집 접수(비동기 — 요약·임베딩 진행 중) |
| 204 | 삭제 성공 |
| 400 / 422 | 잘못된 입력 / 검증 실패 |
| 401 | 토큰 누락·불일치 |
| 404 | 리소스 없음 |
| 409 | 충돌(중복 링크 등) |
| 503 | 엔진 미준비(모델 로딩) · LLM/arXiv 일시 불가(retryable) |

**에러 코드**: `ENGINE_NOT_READY` · `ARXIV_UNREACHABLE` · `ARXIV_NOT_FOUND` · `PDF_PARSE_FAILED` · `PDF_ENCRYPTED` · `LLM_UNAVAILABLE` · `DUPLICATE_PAPER` · `VALIDATION_ERROR` · `NOT_FOUND` · `UNAUTHORIZED`.

---

## 2. 공통 스키마

```jsonc
// Paper (상세)
{
  "id": "1602.05629",
  "source_type": "arxiv",              // 'arxiv' | 'pdf'
  "source_url": "https://arxiv.org/abs/1602.05629",  // nullable
  "pdf_path": null,                    // source_type='pdf'일 때 로컬 경로
  "title": "…", "authors": "McMahan et al.", "authors_full": "…", "year": 2016,
  "abstract": "…",                     // nullable(PDF 초록 식별 실패)
  "summary": {                         // nullable(미생성/실패)
    "tldr": "…", "contribution": "…", "method": "…", "results": "…",
    "model": "claude-…", "generated_at": "…"
  },
  "summary_status": "done",            // pending|processing|done|failed
  "embed_status": "done",              // pending|processing|done|failed
  "embed_source": "abstract",          // 'abstract' | 'first_chunk'
  "projects": [ { "id": "…", "name": "FL Privacy" } ],   // 연결된 프로젝트(표시용)
  "created_at": "…", "updated_at": "…"
}

// PaperListItem (목록용 경량) — abstract·summary 본문 제외, 상태·태그 포함
{ "id","source_type","title","authors","year","projects":[…],
  "summary_status","embed_status","created_at" }

// SearchResult  — 검색 카드는 프로젝트 칩 하나만(밀도) → project는 단수
{ "rank":1, "paper_id":"…", "title":"…", "authors":"…", "year":2016,
  "project": { "id":"…", "name":"FL Privacy" }, "score":0.94, "why":"…" }
// (엔진이 연결 프로젝트를 배열로 준다면 프론트에서 projects[0]로 매핑 — Phase D 확정)

// Classification (일시 계산, 미저장)
{ "project_id":"…", "name":"FL Privacy", "score":0.91, "recommended":true }

// Project
{ "id":"uuid", "name":"FL Privacy", "description":"…", "color":"#…",
  "count":8, "created_at":"…", "updated_at":"…" }

// Link  — MVP UI는 단일 메모를 rationale에 저장. relevance_section은 예약(미노출)
{ "id":12, "paper_id":"…", "project_id":"…",
  "rationale":"…", "relevance_section":null, "created_at":"…" }

// RelatedCandidate (프로젝트 추천 배너)
{ "paper_id":"…", "title":"…", "authors":"…", "year":2017, "sim":0.89 }
```

---

## 3. 엔드포인트

### 3.1 시스템
| Method | Path | UC | 설명 |
|---|---|---|---|
| GET | `/health` | UC-S1 | `{status, real_model, llm_provider}`. 미준비 시 `503 ENGINE_NOT_READY` |

### 3.2 수집 (UC-01)
| Method | Path | 설명 |
|---|---|---|
| POST | `/papers/ingest` | arXiv 경로. body `{arxiv_id}` |
| POST | `/papers/upload` | PDF 경로. `multipart/form-data` (file) |

**POST /papers/ingest** — `202`
```jsonc
// req
{ "arxiv_id": "1602.05629" }
// resp 202  (요약·임베딩은 백그라운드 → 폴링)
{ "paper": { …Paper, "summary_status":"pending", "embed_status":"pending" },
  "duplicate": false }
```
- 중복(dedup 히트) → `200` `{ "paper": {기존}, "duplicate": true }`.
- 예외: `ARXIV_NOT_FOUND`(404) · `ARXIV_UNREACHABLE`(503, retryable).

**POST /papers/upload** — `202` (multipart: `file`, 선택 `source_url`)
```jsonc
// resp 202
{ "paper": { …Paper, "source_type":"pdf" }, "duplicate": false }
```
- 본문·제목 해시 dedup → `200 duplicate:true`.
- 예외: `PDF_PARSE_FAILED`(422) · `PDF_ENCRYPTED`(422). 스캔·암호화는 수동 메타 등록만(요약·본문 없음).

### 3.3 논문 (UC-02·04·06)
| Method | Path | UC | 설명 |
|---|---|---|---|
| GET | `/papers` | UC-04 | 목록. query: `project_id?`, `sort?`(recent\|title), `q?`(제목 필터) → `PaperListItem[]` |
| GET | `/papers/{id}` | UC-06·폴링 | 상세(요약·상태 포함) → `Paper` |
| POST | `/papers/{id}/summary:regenerate` | UC-02 | 실패/보류 요약 재생성 트리거 → `202 {summary_status:"processing"}` |
| DELETE | `/papers/{id}` | — | 삭제(청크·링크·번역 cascade) → `204` |

### 3.4 검색 (UC-05)
**POST /search**
```jsonc
// req
{ "query": "privacy preserving distributed training", "limit": 20 }
// resp 200
{ "query":"…", "total":18, "results":[ …SearchResult ] }
```
- 하이브리드(nomic 0.6 : BM25 0.4, RRF). 결과 0건 → `200 total:0`.

### 3.5 분류 (UC-03)
| Method | Path | 설명 |
|---|---|---|
| GET | `/papers/{id}/classification` | 임베딩 기반 프로젝트 top-2 추천(일시 계산) |

```jsonc
// resp 200 (embed_status=done일 때)
{ "ready": true, "classifications": [ …Classification ] }
// embed 미완료 시
{ "ready": false, "classifications": [] }
```
> 확정은 저장이 아니라 **링크 생성**(3.7 POST /papers/{id}/link)으로 이뤄진다.

### 3.6 프로젝트 (UC-07·09·10)
| Method | Path | UC | 설명 |
|---|---|---|---|
| GET | `/projects` | UC-07 | 목록 → `Project[]` |
| POST | `/projects` | UC-07 | 생성 `{name, description?, color?}` → `201 Project` |
| GET | `/projects/{id}` | UC-09·10 | 상세(연결 논문 + 추천 배너) |
| PATCH | `/projects/{id}` | UC-07 | 수정 `{name?, description?, color?}` → `200 Project` |
| DELETE | `/projects/{id}` | UC-07 | 삭제(링크 cascade, 논문 자체는 유지) → `204` |
| GET | `/projects/{id}/related` | UC-10 | 라이브러리 내 미연결 논문 코사인 top-k. query `limit?` → `{candidates:[RelatedCandidate]}` |

**GET /projects/{id}** — `200`
```jsonc
{ "project": { …Project },
  "recommendations": [ …RelatedCandidate ],           // UC-10, 상위 소수
  "papers": [ { …PaperListItem,
               "link": { "id":12, "rationale":"…", "relevance_section":"…" } } ] }
```

### 3.7 링크 (UC-08)
| Method | Path | 설명 |
|---|---|---|
| POST | `/papers/{id}/link` | 논문↔프로젝트 연결 `{project_id, rationale?}` → `201 Link`. (MVP UI는 단일 메모=rationale. `relevance_section`은 예약, 요청에서 생략) |
| PATCH | `/links/{id}` | 노트 수정 `{rationale?}` → `200 Link` |
| DELETE | `/links/{id}` | 연결 해제 → `204` |
- 동일 (paper, project) 재연결 → `409`(UNIQUE 위반).

### 3.8 번역 (UC-13)
**POST /translate**
```jsonc
// req
{ "paper_id":"1602.05629", "text":"선택 구간 원문…", "target_lang":"ko" }
// resp 200
{ "text":"번역 결과…", "target_lang":"ko", "cached":true }
```
- 캐시 히트 시 `cached:true`(LLM 미호출). 미스/부재에도 매번 호출로 동작(데이터 모델 §7-5).
- 본문 미확보(초록만)면 초록 범위 텍스트만 유효. 예외: `LLM_UNAVAILABLE`(503, retryable).

### 3.9 LLM 설정 (아키텍처 A6)
| Method | Path | 설명 |
|---|---|---|
| GET | `/config/llm` | `{provider, model, available:{cloud,ollama}}` |
| PUT | `/config/llm` | `{provider, model?}` 전환(cloud\|ollama) → `200` |
- `provider="ollama"`는 `localhost:11434` 사용(키 불필요). 미기동 시 `available.ollama=false`.
- 기본 제공자·전송 고지 정책은 **안전명세**에서 확정.

---

## 4. 비동기 폴링 계약

1. `POST /papers/ingest`(또는 `/upload`) → `202`, `summary_status=pending`.
2. 클라이언트가 `GET /papers/{id}`를 폴링(예: 1.5초 간격, 지수 백오프).
3. `embed_status=done` → `GET /papers/{id}/classification`로 분류 추천 표시 가능.
4. `summary_status ∈ {done, failed}` → 폴링 종료. `failed`면 재생성 버튼(`summary:regenerate`).

상태 전이: `pending → processing → done | failed`. 앱 재기동 시 고아 `processing`은 엔진이 `pending`으로 리셋(아키텍처 §5·§6).

---

## 5. 기존 엔진과의 차이

| 상태 | 엔드포인트 |
|---|---|
| **존재** | `GET /health`, `POST /search`, `POST /papers/ingest` |
| **신규** | `POST /papers/upload`, `GET /papers`, `GET /papers/{id}`, `POST /papers/{id}/summary:regenerate`, `DELETE /papers/{id}`, `GET /papers/{id}/classification`, `GET/POST/PATCH/DELETE /projects…`, `GET /projects/{id}/related`, `POST /papers/{id}/link`, `PATCH/DELETE /links…`, `POST /translate`, `GET/PUT /config/llm` |

> 기존 3개도 응답 스키마를 본 명세(§2)에 맞춰 정렬 필요(예: `ingest`가 `202` + `duplicate` 반환).

---

## 6. 범위 밖 (v2.5 flag — 미구현)

- `GET /recommendations`, `POST /recommendations/{id}:dismiss` — 신규 논문 추천(UC-11)
- `GET/PUT /config/alerts` — 알림 설정(UC-12)

기능 플래그 활성 전까지 라우트를 노출하지 않는다(MVP 스펙 §0).
