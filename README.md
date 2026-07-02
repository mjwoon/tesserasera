# Tesserasera

로컬 우선 논문 지식관리 데스크톱 앱.
Tauri 2 + React/TS + Tailwind + Python FastAPI 엔진(사이드카) + SQLite.

---

## 빠른 시작

### 1. 엔진 (Python FastAPI)

```bash
cd engine
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
```

확인: `curl http://127.0.0.1:8765/health`

> 첫 실행 시 sentence-transformers(PyTorch 포함) 설치로 시간이 걸립니다.

### 2. 프론트엔드 (React + Vite)

```bash
# 프로젝트 루트에서
npm install
npm run dev
```

브라우저에서 `http://localhost:5173` 확인.

### 3. Tauri 데스크톱 앱 (Phase B 이후)

```bash
npm run tauri dev
```

> `src-tauri/`는 현재 scaffold만. 사이드카 연결은 Phase B에서.

---

## 구조

```
tesserasera/
  docs/          # 설계 문서 5종 + frontend_impl_brief
  engine/        # Python FastAPI 엔진
    app/         # db · main (Phase A에서 전체 API 추가)
    tests/
  src/           # React/TS 프론트엔드
  src-tauri/     # Rust Tauri 코어 (scaffold)
```

## 환경 변수

`.env.example` 복사 후 `.env`로 이름 변경:

```bash
cp .env.example .env
# ANTHROPIC_API_KEY= 에 키 입력
```

> Phase B에서 Rust 키체인으로 이관. 현재는 개발 편의용.
