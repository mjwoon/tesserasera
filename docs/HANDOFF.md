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

## 2. 현재 위치 (2026-07 기준)

| Phase | 상태 | 내용 |
|---|---|---|
| 0. 설계 | ✅ | 문서 5종 + ADR |
| A. 엔진 코어 API | ✅ | 82 pytest green, 실제 arXiv 왕복 검증 완료 |
| B. Walking skeleton | ✅ | B1~B5 전부. 앱 안에서 엔진 자동 기동·정리·키체인·모델 워밍 |
| C. 프론트(mock) | ⏳ C1·C2·C3 완료 / **C4 남음** | 토큰·타입·컴포넌트 11개·4화면 조립 완료 |
| D. 엔진 연결 | ❌ | mock → real, 폴링·로딩·에러 |
| E. PDF·번역·LLM 제공자 | ❌ | UC-01B, UC-13, cloud/Ollama 전환 |
| F~H | ❌ | v1 완성 · v2 관계 · 배포 |

**바로 다음 할 일: C4(상태 화면) → Phase D(엔진 연결).**

### 검증된 것 / 안 된 것
- ✅ 실제 arXiv(1602.05629) 수집 → nomic 임베딩 → Anthropic 요약 → 분류 준비 왕복
- ✅ 콜드스타트: 엔진 1.0s / 모델 로드 ~13.6s(캐시 존재 시)
- ✅ crash 3경로 정리(SIGKILL·Ctrl-C·엔진만 kill), 고아 processing→pending 리셋
- ✅ `.env` git 미추적·히스토리 없음(보안 점검 통과)
- ⚠️ **GUI 시각 확인 일부 미완**: 스플래시·EngineBadge 렌더, KeyPrompt 타이핑→저장, B3 에러/재시도 버튼 클릭, 모델 downloading 스플래시. 헤드리스라 자동 검증 불가 → 사람이 앱 띄워 확인 필요.
- ⚠️ C3 브라우저 확인 중 발견·수정: 사이드바 프로젝트 클릭이 관계 뷰로 안 이어지던 버그(수정됨).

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
1. **C4 — 상태 화면**: 명세 D-1~D-5(빈 라이브러리 / 요약 생성중 / 요약 실패 / 검색 0건 / 로딩 스켈레톤). `Skeleton`·`EmptyState`·`NoteBlock` 재사용. 상세의 `summary null` 분기는 C3에서 이미 있음.
2. **Phase D — 엔진 연결**: `USE_MOCK=false`, API §4 폴링 계약(ingest 202 → `GET /papers/{id}` 폴링 → embed done 시 분류 → summary done/failed 시 종료), 화면별 로딩·에러, 검색 디바운스, 모달 저장 실제 반영(현재 mock이라 저장해도 프로젝트에 안 꽂힘).

### 알려진 미해결·주의
- **`SearchResult.project` 단수 vs 엔진 배열**: 프론트 타입은 단수 `ProjectRef|null`(검색 카드 칩 1개). 엔진이 배열을 주면 Phase D에서 `projects[0]` 매핑.
- **GUI 시각 미검증분**(§2) — 사람이 앱 띄워 확인.
- 번역(선택→팝오버)은 **Phase E**. C3엔 인라인 힌트 텍스트만 있어야 정상.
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
