# Tesserasera — 인수인계 (채팅 → Claude Code 전환)

> 이 문서를 읽으면 이전 대화 맥락 없이도 이어서 작업할 수 있다.
> **읽는 순서**: 이 문서 → `구현계획.md` → 현재 Phase의 기준 문서.

---

## 1. 제품 한 줄

**모든 분야 대학원생을 위한 로컬 우선 논문 지식관리 데스크톱 앱.**
arXiv/PDF 수집 → AI 요약 → 하이브리드 검색 → **프로젝트(내 연구)와의 관계 추적**.
차별점은 마지막: "이 논문을 왜 저장했고 내 연구 어디에 닿는가".

**스택**: Tauri 2 + React/TS + Tailwind v3 + Python FastAPI 엔진(사이드카) + SQLite + nomic-embed-text-v1.5.

---

## 2. 현재 위치 (2026-07-27 기준)

| Phase | 상태 | 내용 |
|---|---|---|
| 0. 설계 | ✅ | 문서 5종 + ADR |
| A. 엔진 코어 API | ✅ | 82 pytest green, 실제 arXiv 왕복 검증 완료 |
| B. Walking skeleton | ✅ | B1~B5 전부. 앱 안에서 엔진 자동 기동·정리·키체인·모델 워밍 |
| C. 프론트(mock) | ✅ | 토큰·타입·컴포넌트·4화면 + **C4 상태화면(D-1~D-5)** 완료 |
| D. 엔진 연결 | ⏳ D1~D5 완료 / **D6 사용자 실검증 대기** | 아래 §2.1 |
| E. PDF·번역·LLM 제공자 | ❌ | UC-01B, UC-13, cloud/Ollama 전환 |
| F~H | ❌ | v1 완성 · v2 관계 · 배포 |

**바로 다음 할 일: D6 실왕복 검증(`npm run tauri dev`, §2.1 체크리스트) → Phase E.**

### 2.1 Phase C4·D 진행 요약 (2026-07-27)

**C4 — 상태화면 D-1~D-5** ✅ (헤드리스 브라우저 mock으로 시각 검증)
- D-1 빈 라이브러리 / D-2 요약 생성중 / D-3 요약 실패(amber) / D-4 검색 0건 / D-5 로딩 스켈레톤.
- 토큰 추가: `t-warn`/`t-warn-soft`. `EmptyState`에 outline 버튼 variant, `Skeleton`에 `summary-block` variant.

**D1 — 비동기 데이터 계층** ✅ (`src/api.ts` 재작성)
- `engineFetch`(X-Engine-Token 주입) + `configureEngine` + `EngineError`/`jsonOrThrow`/`engineErrorMessage`.
- 읽기 셀렉터 async + mock 폴백: health·projects·papers·paper·search·projectDetail. `search`는 `SearchResult.project` 단수 매핑(엔진 `projects[]`→`[0]`).
- **mock/real 스위치**: `effectiveMock = USE_MOCK && !isTauri`. **Tauri 앱은 USE_MOCK 그대로도 실엔진**(플래그 안 뒤집어도 됨).

**D2 — 부트·스플래시·키** ✅ (`src/Boot.tsx`·`Splash.tsx`·`KeyPrompt.tsx`)
- 참조 JSX 상태머신 이식(get_engine_info→configureEngine→/health 폴링→api_key_present→model_status). UI는 새 토큰·풀뷰포트로 재작성(참조 CSS-var·shadow-window 폐기). `main.tsx`가 `<Boot/>` 렌더.

**D3 — 화면별 로딩·에러** ✅
- 상세(스켈레톤/에러+재시도)·검색(에러+재시도)·프로젝트(로딩/에러)·최상위 로드에러. `Skeleton variant="detail"` 사용.

**D4 — 수집 폴링·모달** ✅ (`AddPaperModal.tsx` 재작성)
- **계약 조정**: `IngestResponse` `{paper, classifications}` → 실제 `{paper, duplicate}`. 분류는 `GET /classification` 분리.
- ingest → getPaper 폴링(1.5s, summary done/failed 종료, embed done 시 getClassification) → linkPaper 저장(추천→클릭 확정, 자동저장 없음 S6). `onSaved`로 라이브러리 갱신.
- api 추가: `ingest`(real)·`getClassification`·`linkPaper`.

**D5 — 검색 디바운스** ✅
- SearchScreen controlled(query/onQueryChange), App이 디바운스(300ms)→`searchApi`.

**D6 — 안전·통합** ⏳ (정적 감사 ✅ / 실왕복 사용자 대기)
- 정적: S2(토큰·키 미노출), S6(AI요약 배지·모델명 미렌더·원문 병기·수동 확정) 통과.
- ⚠️ 실왕복 미검증: 이 환경은 **arXiv egress 차단**(ingest 503 ARXIV_UNREACHABLE)이라 Paper 202/요약/임베딩 실왕복 불가 → 사용자가 `tauri dev`로.

**D6 사용자 체크리스트** (`npm run tauri dev`, 첫 실행 nomic ~500MB·콜드 ~13.6s):
1. 부트 스플래시(엔진→모델→메인) · EngineBadge "실제 모델".
2. 키 프롬프트(.env 키 있으면 스킵이 정상).
3. arXiv `1602.05629` 추가 → transient 전이(수집→요약생성중→분류준비중→옵션) → 저장 → 라이브러리 반영.
4. 상세 폴링(D-2 스켈레톤→요약), 5. 검색 쿼리별 실제 랭킹·0건, 6. 요약 실패→재생성, 7. 종료 후 좀비 없음(`pgrep -f uvicorn`).

### 검증된 것 / 안 된 것
- ✅ 실제 arXiv(1602.05629) 수집 → nomic 임베딩 → Anthropic 요약 → 분류 준비 왕복
- ✅ 콜드스타트: 엔진 1.0s / 모델 로드 ~13.6s(캐시 존재 시)
- ✅ crash 3경로 정리(SIGKILL·Ctrl-C·엔진만 kill), 고아 processing→pending 리셋
- ✅ `.env` git 미추적·히스토리 없음(보안 점검 통과)
- ✅ **GUI 시각 검증(브라우저 mock)**: C4 상태화면·D1~D5 전 화면을 `run-app` 스킬(headless Chromium 스크린샷)로 확인. 부트 Splash/KeyPrompt·모달 전 흐름·검색 디바운스 포함. 콘솔 에러 0.
- ⚠️ **Tauri 실경로 미검증**: get_engine_info·set_api_key invoke, 실제 /health 폴링·모델 다운로드 스플래시 전이, 실 arXiv 왕복 — 헤드리스 불가·arXiv egress 차단 → 사람이 `tauri dev`로(§2.1 체크리스트).
- ⚠️ C3 브라우저 확인 중 발견·수정: 사이드바 프로젝트 클릭이 관계 뷰로 안 이어지던 버그(수정됨).

**dev 프리뷰(mock에서 상태 강제)**: `?state=empty|loading|search-empty|detail-loading|detail-error|search-error`(App), `?boot=engine|downloading|loadingmodel|error|modelerror|needkey`(Boot). effectiveMock 한정, Phase E에서 정리.

---

## 3. 문서 지도 (docs/)

| 문서 | 역할 | 주의 |
|---|---|---|
| `유스케이스.md` | 13개 UC | |
| `데이터모델.md` | SQLite DDL·상태 enum·summary JSON | §7 결정 확정본 |
| `아키텍처.md` | 3-프로세스·신뢰경계·기동 시퀀스 | A1~A6 확정 |
| `API명세.md` | 엔진 HTTP 계약 | **일부 구현이 앞섬 → §6 참고** |
| `안전명세.md` | 프라이버시·비밀·무결성·AI표기 | S9 = 클라우드 기본 확정 |
| `구현계획.md` (v0.2) | Phase 0~H, 의존성, 리스크 | 순서의 단일 출처 |
| `ADR_구현.md` | **구현하며 굳은 결정 7건**(IMPL-01~07) | 왜 그 대안을 버렸는지 포함 |
| `디자인_정보구조.md` | **디자인 정답지** (4화면 + 상태 5개, 토큰·치수) | Phase C/D의 시각 기준 |
| `frontend_impl_brief.md` | 옛 프론트 브리프 | **낡음.** 충돌 시 `디자인_정보구조.md` 우선 |
| `src/TesseraseraApp.jsx` | 옛 참조 구현 | **구조 패턴만** 참고. 디자인은 폐기 |

---

## 4. 반드시 알아야 할 결정들

### 데이터·검색
- **PDF 본문은 `chunks(kind='body')`로 저장하되 `embedding=NULL`·검색 불참.** 벡터·키워드 검색은 대표 1청크(초록/first_chunk)만 — 벤치마크(하이브리드 nomic 0.6 : BM25 0.4 RRF) 보존. 전문 BM25는 v2.
- **nomic 프리픽스 필수**: 저장 `search_document: `, 쿼리 `search_query: `. 짝이 안 맞으면 검색 품질이 조용히 나빠짐.
- `projects.id` = UUID. PDF `papers.id` = 본문·제목 해시 dedup, 실패 시 UUID.

### 비밀·안전
- **키 소스 빌드별 분기**(IMPL-06): release=키체인 전용 / dev 기본=`.env`(키체인 미접근) / `TESSERA_FORCE_KEYCHAIN=1`=dev에서도 키체인.
  - 이유: dev는 ad-hoc 서명 cdhash가 매 빌드 변해 macOS 키체인 프롬프트가 반복됨. **키체인 설계 결함 아님.**
- 키·세션 토큰은 로그·에러·DOM·state에 **절대 미노출**. 로그엔 소스명만(`env(dev)`/`keychain`/`none`).
- **LLM 기본 제공자 = 클라우드** + 최초 실행 고지 + 설정에서 원클릭 로컬(Ollama) 전환.

### 엔진 운영
- **`/health`는 항상 200** + `model_status`(idle|checking|downloading|loading|ready|error). 503 방침 폐기 — 프론트가 다운로드 진행을 읽어야 하므로. `POST /model/retry` 존재.
- 사이드카는 `std::process::Command` 직접 spawn(플러그인 X), **새 프로세스 그룹**(setsid) + pidfile reap + PID 재사용 방어.
- 기동 순서: `cleanup_stale_engine()` → `find_free_port()` → `spawn_engine()`.
- CORS: 로컬 WebView 오리진만 명시 허용(와일드카드 금지). 커스텀 헤더 preflight 때문에 필수.

### UI·디자인 (자주 어긋나는 것)
- **관계 노트는 단일 자유 메모** → `links.rationale`에 저장. `relevance_section`은 스키마에만 두고 **UI 미사용**. (두 필드로 쪼개면 사용자가 헷갈림 — 저장 이유 ≈ 내 연구 관계.)
- **AI 배지는 "AI 요약"만.** `summary.model`·`generated_at`은 데이터 전용, UI 미노출.
- **검색 1위 행은 "왜" 블록 자체를 숨김**(clamp 해제 아님). 점수 막대 = `score×96`, 1위만 accent, 2위↓ `#c7cad1`.
- 상세 패널 3층: 헤더(흰·고정·액션) / 본문(`#fafafb`·읽기) / 메타(출처행 space-between).
- 요약 블록 라벨: 11px **Bold** `#4b5563`(약하게 아님 — 또렷하게).
- 모달: **통합 입력 + PDF 드롭존**(탭 없음). `나중에 분류`도 **같은 옵션 박스**(빈 네모·점수 없음).
- 상태 톤: **무채색 중심**. 실패만 amber 아이콘. 빨간 경고 금지.
- 창은 **풀뷰포트**(사이드바 240 고정 + main flex-1). 참조의 1280×832 shadow-window는 Figma 목업 장치라 폐기.

---

## 5. 남은 작업 (우선순위)

### 즉시
1. **D6 실왕복 검증**: `npm run tauri dev` + 실제 키/arXiv로 §2.1 체크리스트 7항목. 이 환경(헤드리스·arXiv egress 차단)에선 불가 → 사람이.
2. **Phase E — PDF·번역·LLM 제공자**: UC-01B(PDF 업로드+파서), UC-13(번역 팝오버), cloud/Ollama 전환 + 최초 egress 고지(S1/S9). 모달 드롭존은 현재 자리표시만.

### 알려진 미해결·주의
- **`SearchResult.project` 단수 매핑 완료**(D1 `api.ts mapSearchResult`): 엔진이 `projects[]`면 `[0]` 취함. 엔진 실응답 형태는 D6에서 확인.
- **Tauri 실경로 미검증분**(§2) — 사람이 `tauri dev`로.
- **`?state=`/`?boot=` dev 프리뷰는 임시**(effectiveMock 한정) — Phase E에서 제거/정리.
- 번역(선택→팝오버)은 **Phase E**. 상세엔 인라인 힌트 텍스트만 있어야 정상.
- 임베딩 벤치마크는 **ML/AI 코퍼스 345편으로만** 검증됨. 타 분야 품질 미검증(안전명세 S8) → 정직 고지 대상.

---

## 6. 작업 방식 (이 프로젝트에서 잘 통한 것)

- **슬라이스로 쪼개고 각 단계 끝에 정지·보고.** 한 번에 다 짜면 어디서 끊겼는지 진단 불가.
- **계획 먼저 제시 → 확인 → 구현.** 특히 통합 지점(프로세스·네트워크·타입 계약).
- **문서가 단일 출처.** 코드가 문서와 어긋나면 어느 쪽이 맞는지 먼저 정하고 문서부터 고친다.
- **정직한 한계 보고.** "구성상 보장이나 실측 못 함"을 숨기지 말 것(헤드리스 GUI 등).
- 통합 이슈는 mock에선 안 드러남 — 실제 브라우저/실제 arXiv로 한 번은 돌려볼 것(CORS가 이렇게 발견됨).

---

## 7. 빠른 시작

```bash
# 엔진 단독
cd engine && uv run uvicorn app.main:app --host 127.0.0.1 --port 8765
# 프론트(mock)
npm run dev
# 앱 통합
npm run tauri dev
# 키체인 경로 테스트
TESSERA_FORCE_KEYCHAIN=1 npm run tauri dev
```

환경변수: `ANTHROPIC_API_KEY`(dev는 `.env`), `ENGINE_PORT`, `ENGINE_TOKEN`, `TESSERA_SKIP_WARMUP=1`(테스트), `TESSERA_FORCE_KEYCHAIN=1`.

**헤드리스 시각 검증**: `.claude/skills/run-app`(스킬 `run-app`). vite 5173 기동 + headless Chromium 스크린샷 + `?state=`/`?boot=` 프리뷰. 다단계 인터랙션은 `screenshot.mjs`의 `actions`(click/fill/press/wait). Playwright 브라우저 버전 엇갈리면 설치본으로 자동 폴백.
