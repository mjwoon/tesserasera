# Tesserasera — 구현 ADR (Phase A~B)

> 설계 ADR(`ADR.md`, 10건)이 "무엇을 왜 만들까"의 결정이라면, 이 문서는 **구현하며 코드로 확정된** 결정을 기록한다.
> Phase A(엔진 코어 API)·Phase B(walking skeleton) 동안, 설계 문서엔 없던 통합·운영 수준의 선택들.
> 번호는 `IMPL-` 접두어로 설계 ADR과 구분한다.

---

## IMPL-01 — 사이드카 spawn: `std::process::Command` 직접 (플러그인 미사용)

- **맥락**: Rust가 Python 엔진을 사이드카로 띄워야 함. 개발 모드에선 PyInstaller 번들이 아니라 `uv run uvicorn ...` 임의 커맨드를 실행.
- **결정**: `tauri-plugin-shell`(등록 바이너리 방식) 대신 `std::process::Command`로 직접 spawn하고 `Child` 핸들을 Tauri State(Mutex)에 보관.
- **근거**: (1) 개발 모드는 등록 바이너리가 아닌 임의 커맨드라 플러그인 모델과 안 맞음. (2) 종료 정리(IMPL-02)를 위해 Child 핸들을 직접 쥐어야 함.
- **대안 기각**: `tauri-plugin-shell` — 사이드카 등록·권한 모델이 dev 임의 커맨드와 부적합.
- **후속**: PyInstaller → `externalBin` 전환은 배포 단계(구현계획 Phase H). 그때 spawn 경로 재평가.
- **연결**: 아키텍처 A1·A4.

## IMPL-02 — 좀비 방지: 프로세스 그룹 + pidfile reap + PID 재사용 방어

- **맥락**: 부모(Rust)가 crash(SIGKILL)하면 시그널 핸들러가 못 돌아 사이드카가 고아로 남을 수 있음.
- **결정**: 자식을 **새 프로세스 그룹**으로 spawn(`setsid`). 정상/graceful 종료는 그룹 SIGTERM→SIGKILL. crash 대비 **pidfile**을 남기고, 다음 기동 시 `cleanup_stale_engine()`으로 reap. 죽은 PID 재활용을 막기 위해 **커맨드라인 검증**(`is_our_engine_group`) 후에만 kill.
- **근거**: watchdog(엔진이 부모 생존 폴링)는 폴링 간격만큼 좀비가 살고 엔진에 감시 로직을 심어야 함. 프로세스 그룹은 OS 레벨이라 엔진 무침습. PID 재사용 방어가 없으면 stale pidfile이 무관한 프로세스를 죽일 위험.
- **대안 기각**: 부모 PID watchdog(무겁고 엔진 침습), 단순 pidfile kill(PID 재사용 오탐 위험).
- **핵심 순서**: 기동 시 `cleanup_stale_engine()` → `find_free_port()` → `spawn_engine()`. 고아를 죽인 뒤 새 엔진을 띄워 동일 DB 동시 접속 구간 제거.
- **연결**: 안전명세 S3·S4.

## IMPL-03 — `/health` 200 유지 + `model_status` 노출 (503 방침 폐기)

- **맥락**: API명세 §3.1은 미준비 시 `503 ENGINE_NOT_READY`를 상정했으나, 실제 구조는 엔진이 즉시 서빙 가능하고 **모델만 백그라운드 워밍**.
- **결정**: `/health`는 항상 `200`을 반환하고 `{status, real_model, llm_provider, model_status}`로 준비도를 노출. `model_status ∈ {idle, checking, downloading, loading, ready, error}`. 모델 재시작용 `POST /model/retry`(토큰 필요) 신규.
- **근거**: 503으로 막으면 프론트가 다운로드/로딩 **진행 상태를 읽을 수 없음**. 200 + 상태 필드라야 스플래시가 단계를 표시(A5).
- **대안 기각**: `503 ENGINE_NOT_READY` — 진행 표시 불가, 준비 중을 "실패"로 오인.
- **후속**: **API명세 §3.1 갱신 필요**(현재 `503` 표기 → `200 + model_status`, `/model/retry` 추가).
- **연결**: API명세 §3.1(개정 대상), 아키텍처 A5.

## IMPL-04 — CORS: 로컬 WebView 오리진만 허용 (와일드카드 금지)

- **맥락**: WebView(`localhost:5173`)와 엔진(`127.0.0.1:랜덤포트`)이 **다른 오리진**. 커스텀 헤더 `X-Engine-Token`이 preflight(OPTIONS)를 유발. Phase A의 TestClient는 CORS를 우회해 안 드러나다가, 실제 브라우저가 붙는 Phase B(B3)에서 표면화.
- **결정**: `CORSMiddleware`로 **로컬 WebView 오리진만** 명시 허용(와일드카드 `*` 금지). 외부 오리진은 ACAO 미부여로 차단. 테스트로 고정(외부 오리진 거부 검증).
- **근거**: 안전명세 S4("로컬 WebView 전용, 외부 오리진 금지"). 와일드카드는 로컬 바인딩 취지를 훼손.
- **연결**: 안전명세 S4. → 아키텍처에 "CORS(로컬 오리진 허용)가 실제 필요" 반영 대상.

## IMPL-05 — 모델 워밍: lifespan 백그라운드 스레드 (프리로드)

- **맥락**: nomic 로드는 콜드스타트가 있음(캐시 존재 시 ~13.6s, torch+모델). 이걸 요청 경로에서 하면 첫 검색이 느림.
- **결정**: FastAPI lifespan에서 `warmup_model()`을 **daemon 스레드**로 시작(`TESSERA_SKIP_WARMUP≠1`). 엔진은 즉시 `/health` 응답, 모델은 백그라운드로 싱글턴을 채움. 상태는 IMPL-03의 `model_status`로 노출.
- **근거**: 엔진 가용성과 모델 준비를 분리. 프리로드로 첫 검색도 빨라짐(A5).
- **대안 기각**: 첫 요청 시 lazy 로드(첫 검색 지연), 기동 블로킹 로드(엔진 응답 지연).
- **테스트**: `conftest.py`에 `TESSERA_SKIP_WARMUP=1` → 테스트가 500MB 다운로드하지 않음.
- **연결**: 아키텍처 A5.

## IMPL-06 — 키 소스 우선순위: 빌드별 분기 (dev 서명 회피)

- **맥락**: dev 빌드는 ad-hoc(linker) 서명이라 cdhash가 **매 빌드 변함** → macOS가 "새 앱"으로 보고 키체인 접근 프롬프트를 반복. `tauri dev`는 코드 수정마다 재빌드라 사실상 매번 프롬프트.
- **결정**: `resolve_api_key()` 우선순위를 빌드별로 분기.
  - **release**: 키체인 → none (키체인 전용, B4 계약 유지, `.env`·FORCE는 `#[cfg(debug_assertions)]`로 컴파일 제외).
  - **dev 기본**: `.env` → none (**키체인 미접근** → 프롬프트 원천 차단).
  - **dev + `TESSERA_FORCE_KEYCHAIN=1`**: 키체인 → `.env` → none (키체인/KeyPrompt 경로 테스트용 탈출구).
- **근거**: 안전명세 S2(배포 시 키체인·평문 금지)는 release에서 그대로 유지. dev 반복 프롬프트는 서명 불안정 탓이지 키체인 설계 결함이 아니므로, dev만 우회하고 탈출구를 남김. dev 자체서명 인증서 방식은 `tauri dev`(`cargo run` 생짜 실행)에 안 먹어 번거로움.
- **대안 기각**: (1) 순수 ad-hoc 안정 서명 — cdhash 기반이라 여전히 불안정. (2) dev 자체서명 cert — dev 실행 경로에 codesign 훅 필요, 번거로움. (3) `.env`로 완전 회귀 — S2 위반, B4 되돌림.
- **불변**: 키 값·세션 토큰은 로그·엔진 응답·DOM·state에 미노출. 로그엔 소스명(`env(dev)`/`keychain`/`none`)만.
- **연결**: 안전명세 S2, 아키텍처 A2.

## IMPL-07 — 진행 표시 = 단계 라벨, 폴링 상한으로 무한 대기 방지

- **맥락**: 첫 실행 모델 다운로드(수백 MB)·콜드스타트를 사용자가 "멈췄나?" 없이 기다리게 해야 함.
- **결정**: 진행 표시는 **단계 라벨**(`downloading` "모델 다운로드 중…" / `loading` "모델 로딩 중…")로. %바는 `huggingface_hub` 콜백 훅이 필요해 MVP 제외. 폴링엔 상한: **엔진 첫 접촉 90s / 모델 대기 10분**, 초과 시 error + 재시도(무한 루프 금지).
- **근거**: 단계 라벨로 "멈춤 불안 제거"라는 목적은 달성. %바는 복잡도 대비 이득이 작음. 상한은 UC-S1 예외(E1) 구현.
- **대안 기각**: %진행바(MVP 과투자), 무한 폴링(영구 스플래시 위험).
- **연결**: 아키텍처 A5, 유스케이스 UC-S1(E1).

---

## 부록: 이 문서에서 파생된 문서 갱신 대상

- **API명세 §3.1**: `/health` 응답에 `model_status` 추가, `503 ENGINE_NOT_READY` → `200 + model_status`, `POST /model/retry` 신규 (IMPL-03).
- **아키텍처**: CORS(로컬 오리진 허용)가 실제 필요함을 S4 관련 절에 반영 (IMPL-04).

> 위 두 건은 다음 문서 정합 작업에서 반영한다(현재 구현엔 지장 없음).
