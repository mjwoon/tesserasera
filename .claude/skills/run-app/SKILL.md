---
name: run-app
description: Use when asked to run, launch, or screenshot the Tesserasera frontend, or to visually confirm a UI change works in the real app (not just tests). Covers the Vite dev server (port 5173), driving headless Chromium via the bundled screenshot.mjs, and the dev-only ?state= overrides for the C4 state screens.
---

# Tesserasera 프론트 구동 · 시각 확인

Vite + React + TS 프론트. 엔진(Python 사이드카) 없이 **mock 데이터로 브라우저 단독 구동**되며,
이 skill은 그 화면을 headless Chromium으로 열어 스크린샷까지 찍는 절차를 굳혀둔 것이다.
(Tauri 통합 구동은 `npm run tauri dev` — 별개. 여기선 순수 프론트만.)

## 1. dev 서버 (Vite, 포트 5173 고정)

`vite.config.ts`가 `strictPort: true`라 5173이 점유돼 있으면 **바로 죽는다**(다른 포트로 안 옮김).
먼저 죽이고 띄운 뒤, sleep 말고 포트를 폴링한다.

```bash
pkill -f vite 2>/dev/null   # 이전 인스턴스 정리 (EADDRINUSE 방지)
cd /Users/mjwoon/Workspace/tesserasera
(npm run dev > /tmp/vite.log 2>&1 &)
timeout 30 bash -c 'until curl -sf http://localhost:5173 >/dev/null; do sleep 1; done' \
  && echo SERVING || { echo TIMEOUT; cat /tmp/vite.log; }
```

끝나면 반드시 `pkill -f vite`로 정리.

## 2. 화면 구동 + 스크린샷

브라우저 드라이버는 이 디렉터리의 `screenshot.mjs`. shots.json을 넘기면 여러 화면을 연속 촬영한다.

```bash
DIR=/Users/mjwoon/Workspace/tesserasera/.claude/skills/run-app
OUT=/private/tmp/.../scratchpad   # 스크래치패드 등 임시 경로
cat > /tmp/shots.json <<JSON
{ "base": "http://localhost:5173", "outDir": "$OUT",
  "shots": [
    { "name": "library",   "path": "/" },
    { "name": "d1-empty",  "path": "/?state=empty" },
    { "name": "d4-empty",  "path": "/?state=search-empty" },
    { "name": "d5-loading","path": "/?state=loading" },
    { "name": "d2-summarizing",  "path": "/", "clickText": "You Only Look Once" },
    { "name": "d3-failed",       "path": "/", "clickText": "Deep Leakage from Gradients" }
  ] }
JSON
node "$DIR/screenshot.mjs" /tmp/shots.json
```

단발이면: `node "$DIR/screenshot.mjs" --url 'http://localhost:5173/?state=empty' --out /tmp/d1.png`

**다단계 인터랙션**(모달·검색 타이핑 등)은 shot에 `actions` 배열을 넣는다. 지원 액션:
`{"click":"텍스트"}` · `{"clickRole":{"role":"button","name":"추가"}}` · `{"fill":{"sel":"input[placeholder='…']","value":"…"}}` · `{"press":"Enter"}` · `{"wait":1200}`.
예(논문 추가 모달 프리뷰까지): 
```json
{ "name":"modal", "path":"/", "actions":[
  {"click":"논문 추가"},
  {"fill":{"sel":"input[placeholder='1602.05629']","value":"1602.05629"}},
  {"press":"Enter"}, {"wait":1400} ] }
```
React 컨트롤드 인풋은 `fill`/`press`로(값 직접 대입은 onChange를 안 태움). 버튼 텍스트가 중복될 땐(`추가` vs 사이드바 `+ 논문 추가`) 입력 포커스 후 `press Enter`가 안전.

**찍은 PNG를 Read로 실제로 열어 눈으로 볼 것.** 빈 프레임 = 구동 실패. 끝에 `CONSOLE_ERRORS: none` 확인.

## 3. dev 전용 상태 오버라이드 `?state=`

mock이 동기라 빈/로딩 상태가 자연 발생하지 않는다. `src/App.tsx`의 `readStateOverride()`가
URL 쿼리로 강제 렌더한다 (Phase D에서 실제 async 조건과 연결하며 제거 예정):

| `?state=` | 화면 | 비고 |
|---|---|---|
| `empty` | D-1 빈 라이브러리 (+빈 프로젝트 사이드바) | |
| `search-empty` | D-4 검색 0건 | 검색 탭으로 자동 진입 |
| `loading` | D-5 로딩 스켈레톤 | 라이브러리·검색 둘 다 |

D-2(요약 생성 중)·D-3(요약 실패)는 오버라이드가 아니라 **픽스처 논문 클릭**으로 도달:
- D-2: `You Only Look Once`(YOLO, `1506.02640`, summary_status=processing)
- D-3: `Deep Leakage from Gradients`(`1906.08935`, summary_status=failed)

## 4. 이 프로젝트에서 실제로 밟은 함정

- **Playwright 브라우저 버전 엇갈림.** npx로 불러온 playwright가 요구하는 Chromium 빌드
  (예: 1228)와 로컬 설치본(예: 1208)이 다르면 `Executable doesn't exist`로 죽는다.
  `screenshot.mjs`가 설치된 `chromium_headless_shell-*`를 자동 탐색해 `executablePath`로
  재시도하니 보통 그냥 된다. 근본 해결은 `npx playwright install chromium` 한 번.
- **playwright 모듈이 프로젝트 node_modules에 없음.** npx 캐시(`~/.npm/_npx/*/node_modules`)에
  있어 `screenshot.mjs`가 거기서 해석한다. 없으면 `npx playwright --version` 한 번 실행해 받아둔다.
- **React 컨트롤드 인풋.** `el.value=` 직접 대입은 onChange를 안 태운다. 클릭/타이핑으로.
- **strictPort.** 5173 점유 시 조용히 실패 — 항상 먼저 `pkill -f vite`.
