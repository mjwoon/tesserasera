# Tesserasera — 프론트엔드 구현 브리프 (Claude Code용)

> 이 문서는 Claude Code에 그대로 붙여넣어 작업을 시작하기 위한 컨텍스트 + 작업 지시서다.
> 시각·구조의 정답지는 `src/TesseraseraApp.jsx`(Figma Dev Mode 추출 → 단일 파일 참조 구현)다.
> **목표: 이 단일 파일을 실제 레포 구조로 펼치고, TS 타입·토큰·엔진 연결·상태 처리를 붙인다.**

---

## 0. 프로젝트 컨텍스트

- **제품**: Tesserasera — ML/AI 연구자용 로컬 우선 논문 지식관리 데스크톱 앱.
- **스택**: Tauri 2 + React/TS + Tailwind (npm) + Python FastAPI 엔진(사이드카).
- **현재 상태**
  - `engine/` — Python 엔진(db·embed·search·ingest·summarize·main) **구현·테스트 완료(13/13)**. `localhost:8765`.
  - `src/` — React/TS 스켈레톤. `api.ts`(엔진 호출 클라이언트) 일부 존재. **UI 미구현.**
  - `src-tauri/` — Rust 코어 스켈레톤(사이드카 기동/종료).
  - `src/TesseraseraApp.jsx` — **참조 구현(이번 작업의 정답지)**. 4화면 + 모달 + 네비 동작.
- **디자인 원칙**(ADR-010): 라이트모드 단일창, 정보밀도 우선. 좌측 고정 사이드바 + 메인 전환.
  공유 "논문 행" 컴포넌트. 검색 결과엔 "왜 떴는지" 근거 + 점수 바.

작업 시작 전 `src/TesseraseraApp.jsx`와 `docs/ADR.md`를 먼저 읽을 것.

---

## 1. 디자인 토큰 (Figma 추출값 — 그대로 사용)

```
accent        #4f46e5     accent-soft   #eef2ff
text          #1a1d21     text-2        #6b7280     text-3   #9ca3af
border        #e5e7eb     border-2      #edeef1
bg            #ffffff     bg-subtle     #fafafb     chip     #f2f3f6
success       #168d59     success-soft  rgba(22,141,89,.15)
overlay       rgba(26,29,33,.35)
modal-shadow  0 12px 32px rgba(0,0,0,.18)
```

- **폰트**: Inter (400/500/600/700).
- **타입 스케일(px)**: 9·9.5·10·10.5·11·11.5·12·12.5·13·13.5·14·14.5·15·16·17·19.
- **letter-spacing**: h1 −0.19 / 모달제목 −0.16 / 로고 −0.15 / PROJECTS 라벨 +0.63 / 요약 라벨 +0.42 / 리스트 라벨 +0.33 / 왜·메모 라벨 +0.19.
- **radius(px)**: 2·3·4·5·6·7·8·9·10·14.
- **레이아웃**: 사이드바 240 + 메인 1040 = 1280, 높이 832. 라이브러리: 리스트 600 + 상세 440.

**스타일링 방식 결정**: 토큰을 `tailwind.config.ts`의 `theme.extend`(colors/fontSize/borderRadius/boxShadow)에 등록하고,
컴포넌트는 Tailwind 클래스로 작성한다. 단 임의값(`text-[13.5px]`) 남발 금지 — 토큰으로 매핑되지 않는 1회성 값만 임의값 허용.
(참조 구현은 CSS 변수로 짜여 있으니, 그 변수↔Tailwind 토큰 대응표를 먼저 만들 것.)

---

## 2. 타깃 파일 구조

```
src/
  main.tsx
  App.tsx                  # 셸: view 상태(library|search|project) + projectId + modal
  index.css                # Inter import + Tailwind base + 토큰(필요 시 CSS var 백업)
  types.ts                 # Paper, Project, SearchResult, Classification, Summary
  api.ts                   # 엔진 클라이언트 (기존 확장) + USE_MOCK 토글
  mock/fixtures.ts          # 개발용 mock (참조 구현의 데이터 이관)
  components/
    Sidebar.tsx
    PaperRow.tsx           # 라이브러리/프로젝트 공유 행
    Chip.tsx
    ScoreBar.tsx           # 검색 점수 바 (width = score*120)
    WhyPill.tsx            # "왜"/"메모" 공유 pill (label + text)
    SummaryBlock.tsx       # 상세 패널 요약 블록 (label + body)
    RecCard.tsx            # 프로젝트 추천 카드
  screens/
    LibraryScreen.tsx
    SearchScreen.tsx
    ProjectScreen.tsx
  modals/
    AddPaperModal.tsx
```

---

## 3. 엔진 API 계약

엔진은 `127.0.0.1:8765`. `api.ts`는 `USE_MOCK` 플래그로 mock ↔ 실제를 전환한다.

| 메서드 | 엔드포인트 | 응답(형태) | 상태 |
|---|---|---|---|
| GET  | `/health` | `{status, real_model: bool}` | **존재** |
| POST | `/search` `{query}` | `{query, total, results: SearchResult[]}` | **존재** |
| POST | `/papers/ingest` `{arxiv_id}` | `{paper: Paper, classifications: Classification[]}` | **존재** |
| GET  | `/projects` | `Project[]` | **신규 필요** |
| GET  | `/papers?project_id=` | `Paper[]` | **신규 필요** |
| GET  | `/papers/{id}` | `Paper`(summary 포함) | **신규 필요(상세 패널)** |
| POST | `/papers/{id}/link` `{project_id, note?}` | `{ok}` | **신규 필요(+추가/저장)** |

> 엔진에 없는 엔드포인트(`/projects`·`/papers`·`/papers/{id}`·link)는 프론트 진행과 별개로
> `engine/app/main.py`에 추가해야 한다. 프론트는 그 계약에 맞춰 `api.ts`를 작성하되,
> 엔진 미구현 구간은 mock로 막아 두고 엔진 PR을 따로 만든다.

**타입(요지)**
```ts
type Summary = { "TL;DR": string; "핵심 기여": string; "방법": string; "결과·한계": string };
type Paper = { id: string; title: string; authors: string; authorsFull?: string;
               year: number; project?: string | null; source?: string; summary?: Summary | null };
type Project = { id: string; name: string; count: number; description?: string };
type SearchResult = { rank: number; title: string; authors: string; year: number;
                      project?: string | null; score: number; why: string };
type Classification = { project: string; name: string; score: number; recommended: boolean };
```

---

## 4. 작업 단계 (plan → code → review)

**Phase A — 기반**
- `tailwind.config` 토큰 등록 + `index.css`(Inter, base).
- `types.ts`, `api.ts`(USE_MOCK), `mock/fixtures.ts`(참조 구현 데이터 이관).
- 수용 기준: `npm run dev` 로 빈 셸이 토큰 적용된 채로 뜬다.

**Phase B — 공유 컴포넌트**
- `Sidebar / PaperRow / Chip / ScoreBar / WhyPill / SummaryBlock / RecCard` 구현.
- 수용 기준: Storybook 없이도 각 컴포넌트가 참조 구현과 시각적으로 1:1(색·간격·폰트).

**Phase C — 화면 조립(mock)**
- `LibraryScreen`(행 선택→상세 갱신), `SearchScreen`(쿼리 입력·결과·왜·점수),
  `ProjectScreen`(헤더·추천 배너·논문 리스트), `AddPaperModal`(수집 프리뷰·분류 선택·저장).
- `App.tsx` 셸: 사이드바 네비, 프로젝트 클릭→프로젝트 뷰, +논문추가→모달.
- 수용 기준: `USE_MOCK=true`에서 참조 구현과 동일하게 클릭·전환·모달이 동작.

**Phase D — 엔진 연결**
- `USE_MOCK=false`. 각 화면에 **로딩 / 에러 / 빈 상태** 추가(참조 구현엔 없음 — 새로 설계).
- 검색은 디바운스, ingest는 입력→수집 사이 스피너.
- 수용 기준: 엔진 기동 상태에서 실제 arXiv 논문 수집·검색·분류 저장까지 왕복.

**Phase E — Tauri 통합**
- 엔진 사이드카 기동/종료 확인(TidyDog의 PyInstaller→externalBin 패턴 참고).
- 수용 기준: `npm run tauri dev`로 단일 창에서 전부 동작.

> 리팩터링·문서화는 의도적으로 **새 세션**에서(이전 구현 맥락 없이 객관적으로).

---

## 5. 제약·주의

- UI 한국어 문자열은 참조 구현 그대로 유지(요약 4블록 라벨: TL;DR / 핵심 기여 / 방법 / 결과·한계).
- 데스크톱 1280px 기준. 반응형은 이번 범위 밖(창 최소폭만 보장).
- 점수 바 폭 = `score * 120px`. 검색 1위만 accent(인디고), 2위↓는 muted.
- 모달은 메인 영역 위 overlay. 바깥 클릭·✕·취소로 닫힘.
- `frontend-design` 가이드라인 적용(토큰·컴포넌트 기반, 임의값 최소화).
- 픽셀 복제가 아니라 "토큰·컴포넌트로 재현"(ADR-010): 유지보수성 우선.
```
