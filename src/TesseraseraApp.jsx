import { useState, useMemo, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";

/* =============================================================================
   Tesserasera — MVP UI (Figma Dev Mode 추출 → React 구현)
   - 디자인 토큰을 의미 단위로 정리(--accent, --text 등)해 하드코딩 hex 제거
   - 4화면(라이브러리/검색/프로젝트/논문추가 모달) + 사이드바 네비 동작
   - 데이터는 엔진 API 응답 형태 그대로. USE_MOCK=false 로 바꾸면 실제 엔진 호출
   ============================================================================= */

const USE_MOCK = true;

/* ── 엔진 연결 (B3) ─────────────────────────────────────────────────────────
   Tauri 환경이면 Rust(get_engine_info)에서 base_url·token을 받아 실제 엔진을 쓰고,
   브라우저 단독 dev면 mock을 유지한다(A1). 토큰은 engineCfg에만 살며, fetch 래퍼
   내부에서만 사용 — console·에러·DOM·React state에 절대 노출하지 않는다(S2). */
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const effectiveMock = USE_MOCK && !isTauri;

const engineCfg = { baseUrl: null, token: null };

async function engineFetch(path, opts = {}) {
  if (!engineCfg.baseUrl) throw new Error("engine not configured");
  const headers = { ...(opts.headers || {}) };
  if (engineCfg.token) headers["X-Engine-Token"] = engineCfg.token;
  return fetch(`${engineCfg.baseUrl}${path}`, { ...opts, headers });
}

// /health 폴링 상한: 무한 스플래시 방지 (UC-S1 E1)
const HEALTH_TIMEOUT_MS = 90000;    // 엔진 첫 접촉 상한
const HEALTH_INTERVAL_MS = 1000;
const MODEL_TIMEOUT_MS = 600000;    // 모델 다운로드/로드 상한(10분, stall 가드) — A5

/* ── 디자인 토큰 (Figma 추출값) ─────────────────────────────────────────── */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

.tess {
  --accent:        #4f46e5;
  --accent-soft:   #eef2ff;
  --text:          #1a1d21;
  --text-2:        #6b7280;
  --text-3:        #9ca3af;
  --border:        #e5e7eb;
  --border-2:      #edeef1;
  --bg:            #ffffff;
  --bg-subtle:     #fafafb;
  --chip:          #f2f3f6;
  --success:       #168d59;
  --success-soft:  rgba(22,141,89,.15);
  --overlay:       rgba(26,29,33,.35);

  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: var(--text);
  -webkit-font-smoothing: antialiased;
}
.tess *,.tess *::before,.tess *::after{box-sizing:border-box;margin:0;padding:0}
.tess button{font-family:inherit;cursor:pointer;border:0;background:none}

/* 창 프레임 */
.tess-wrap{overflow:auto;background:#e9eaee;padding:16px;display:flex;justify-content:center}
.window{width:1280px;height:832px;display:flex;background:var(--bg);
  border:1px solid var(--border);border-radius:12px;overflow:hidden;
  box-shadow:0 8px 40px rgba(0,0,0,.10);position:relative}

/* 사이드바 */
.sidebar{width:240px;flex:none;background:var(--bg-subtle);border-right:1px solid var(--border);
  display:flex;flex-direction:column;gap:4px;padding:20px 12px 16px}
.logo{display:flex;align-items:center;gap:8px;padding:4px 8px}
.logo-mark{width:20px;height:20px;border-radius:5px;background:var(--accent);position:relative;flex:none}
.logo-mark i{position:absolute;width:6px;height:6px;border-radius:1px;background:#fff}
.logo-mark i:nth-child(1){left:4px;top:4px}
.logo-mark i:nth-child(2){left:11px;top:11px;background:rgba(255,255,255,.6)}
.logo-name{font-size:15px;font-weight:600;letter-spacing:-.15px}
.sb-gap{height:12px}.sb-gap.lg{height:16px}

.nav{display:flex;align-items:center;gap:10px;height:36px;padding:9px 10px;border-radius:7px;width:216px}
.nav:hover{background:#f1f1f4}
.nav.active{background:var(--accent-soft)}
.nav .ico{width:16px;height:16px;border:1.5px solid var(--text-3);border-radius:4px;flex:none}
.nav span{font-size:13.5px;font-weight:500;color:var(--text-2)}
.nav.active .ico{border-color:var(--accent)}
.nav.active span{font-weight:600;color:var(--accent)}

.proj-label{padding:4px 10px;font-size:10.5px;font-weight:600;letter-spacing:.63px;color:var(--text-3)}
.proj{display:flex;align-items:center;justify-content:space-between;height:32px;
  padding:7px 10px;border-radius:6px;width:216px}
.proj:hover{background:#f1f1f4}
.proj.active{background:var(--accent-soft)}
.proj .l{display:flex;align-items:center;gap:8px}
.proj .dot{width:8px;height:8px;border-radius:2px;background:var(--accent);flex:none}
.proj .nm{font-size:13px;color:var(--text-2)}
.proj.active .nm{font-weight:600;color:var(--accent)}
.proj .ct{font-size:11.5px;color:var(--text-3)}
.spacer{flex:1}
.addbtn{height:40px;width:216px;border-radius:8px;background:var(--accent);
  color:#fff;font-size:13.5px;font-weight:600;display:flex;align-items:center;justify-content:center}
.addbtn:hover{background:#4338ca}

/* 메인 */
.main{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--bg)}
.header{height:72px;flex:none;border-bottom:1px solid var(--border-2);
  display:flex;align-items:center;justify-content:space-between;padding:0 28px}
.h-title{display:flex;align-items:center;gap:10px}
.h-title h1{font-size:19px;font-weight:700;letter-spacing:-.19px}
.h-title .cnt{font-size:12.5px;color:var(--text-3)}
.sort{border:1px solid var(--border);border-radius:7px;padding:7px 12px;
  font-size:12.5px;font-weight:500;color:var(--text-2)}

/* 라이브러리 본문 */
.lib-body{flex:1;display:flex;min-height:0}
.paperlist{width:600px;flex:none;border-right:1px solid var(--border-2);
  overflow-y:auto;padding-top:8px}
.row{display:flex;flex-direction:column;gap:7px;padding:15px 24px;
  border-bottom:1px solid var(--border-2);cursor:pointer}
.row:hover{background:#fafafb}
.row.sel{background:var(--accent-soft)}
.row .ttl{font-size:14px;font-weight:600;line-height:20px}
.row.sel .ttl{color:var(--accent)}
.row .meta{font-size:12px;color:var(--text-2)}
.chip{display:inline-flex;background:var(--chip);border-radius:5px;padding:3px 8px;
  font-size:10.5px;font-weight:500;color:var(--text-2)}

/* 상세 패널 */
.detail{width:440px;flex:none;background:var(--bg-subtle);overflow-y:auto;
  padding:24px 28px;display:flex;flex-direction:column;gap:18px}
.detail .d-title{font-size:17px;font-weight:700;line-height:24px}
.detail .d-auth{font-size:12px;color:var(--text-2);line-height:18px}
.d-actions{display:flex;align-items:center;gap:8px}
.d-link{border:1px solid var(--border);border-radius:6px;padding:6px 10px;
  font-size:12px;font-weight:500;color:var(--accent)}
.d-tchip{background:var(--accent-soft);border-radius:6px;padding:5px 8px;
  font-size:11px;font-weight:500;color:var(--accent)}
.divider{height:1px;background:var(--border);width:100%}
.sum-head{display:flex;align-items:center;gap:6px}
.sum-head b{font-size:12.5px;font-weight:600}
.badge{background:var(--chip);border-radius:4px;padding:2px 6px;
  font-size:9.5px;font-weight:500;color:var(--text-3)}
.sum{display:flex;flex-direction:column;gap:5px}
.sum .lbl{font-size:10.5px;font-weight:600;letter-spacing:.42px;color:var(--text-3)}
.sum .txt{font-size:13px;line-height:20px}

/* 검색 */
.search-top{flex:none;border-bottom:1px solid var(--border-2);
  display:flex;flex-direction:column;gap:14px;padding:24px 28px 20px}
.searchbar{height:50px;border:1.5px solid var(--accent);border-radius:10px;background:#fff;
  display:flex;align-items:center;gap:10px;padding:0 16px}
.searchbar .mag{width:18px;height:18px;border:1.5px solid var(--text-2);border-radius:9px;flex:none}
.searchbar input{border:0;outline:0;flex:1;font-size:14.5px;color:var(--text);font-family:inherit;background:transparent}
.searchbar input::placeholder{color:var(--text-3)}
.search-meta{display:flex;align-items:center;gap:8px;font-size:12px}
.search-meta .a{font-weight:500;color:var(--text-2)}
.search-meta .sep{width:3px;height:3px;border-radius:2px;background:var(--text-3)}
.search-meta .b{color:var(--text-3)}
.results{overflow-y:auto;flex:1}
.result{display:flex;gap:16px;padding:16px 28px;border-bottom:1px solid var(--border-2)}
.result:hover{background:#fafafb}
.rk{width:24px;height:24px;flex:none;display:flex;align-items:center;justify-content:center;
  font-size:13px;font-weight:600;color:var(--text-3)}
.result.top .rk{color:var(--accent)}
.result .col{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.result .col .ttl{font-size:14px;font-weight:600;line-height:20px}
.result .col .meta{font-size:12px;color:var(--text-2)}
.why{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;
  background:var(--bg-subtle);border-radius:6px;padding:6px 10px;max-width:100%}
.why .k{font-size:9.5px;font-weight:700;letter-spacing:.19px;color:var(--text-3);flex:none}
.why .v{font-size:11.5px;color:var(--text-2)}
.sc{width:120px;flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:5px}
.sc .val{font-size:12.5px;font-weight:600;color:var(--text-2)}
.result.top .sc .val{color:var(--accent)}
.sc .track{width:120px;height:5px;border-radius:3px;background:var(--border-2);overflow:hidden}
.sc .fill{height:5px;border-radius:3px;background:var(--text-3)}
.result.top .sc .fill{background:var(--accent)}

/* 프로젝트 */
.proj-header{flex:none;border-bottom:1px solid var(--border-2);
  display:flex;flex-direction:column;gap:6px;padding:24px 28px 18px}
.proj-header .top{display:flex;align-items:center;gap:10px}
.proj-header .sq{width:12px;height:12px;border-radius:3px;background:var(--accent)}
.proj-header h1{font-size:19px;font-weight:700;letter-spacing:-.19px}
.proj-header .cnt{font-size:12.5px;color:var(--text-3)}
.proj-header .desc{font-size:12.5px;color:var(--text-2);line-height:18px}
.proj-body{flex:1;overflow-y:auto}
.rec-banner{background:var(--bg-subtle);border-bottom:1px solid var(--border-2);
  display:flex;flex-direction:column;gap:12px;padding:18px 28px 20px}
.rec-head{display:flex;align-items:center;gap:8px}
.rec-head b{font-size:13px;font-weight:600}
.pill-ai{background:var(--accent-soft);border-radius:4px;padding:2px 7px;
  font-size:10px;font-weight:600;color:var(--accent)}
.rec-cards{display:flex;gap:12px}
.rec-card{flex:1;min-width:0;background:#fff;border:1px solid var(--border);border-radius:10px;
  padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.rec-card .ttl{font-size:13.5px;font-weight:600;line-height:19px}
.rec-card .meta{font-size:11.5px;color:var(--text-2)}
.rec-foot{display:flex;align-items:center;justify-content:space-between}
.sim{display:flex;align-items:center;gap:5px}
.sim .k{font-size:10.5px;color:var(--text-3)}
.sim .v{font-size:12px;font-weight:600;color:var(--accent)}
.acts{display:flex;gap:8px}
.btn-skip{padding:6px 10px;border-radius:6px;font-size:11.5px;font-weight:500;color:var(--text-3)}
.btn-skip:hover{background:#f1f1f4}
.btn-add{padding:6px 12px;border-radius:6px;background:var(--accent);
  font-size:11.5px;font-weight:600;color:#fff}
.btn-add:hover{background:#4338ca}
.list-label{padding:16px 28px 8px;font-size:11px;font-weight:600;letter-spacing:.33px;color:var(--text-3)}
.prow{display:flex;flex-direction:column;gap:6px;padding:14px 28px;border-bottom:1px solid var(--border-2)}
.prow .ttl{font-size:14px;font-weight:600;line-height:20px}
.prow .meta{font-size:12px;color:var(--text-2)}
.note{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;
  background:var(--bg-subtle);border-radius:6px;padding:6px 10px}
.note .k{font-size:9.5px;font-weight:700;letter-spacing:.19px;color:var(--text-3)}
.note .v{font-size:11.5px;color:var(--text-2)}

/* 모달 */
.overlay{position:absolute;inset:0;background:var(--overlay);display:flex;
  align-items:flex-start;justify-content:center}
.modal{width:520px;margin-top:150px;background:#fff;border:1px solid var(--border);
  border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);overflow:hidden;
  display:flex;flex-direction:column}
.m-head{display:flex;align-items:center;justify-content:space-between;padding:20px 24px 16px}
.m-head h2{font-size:16px;font-weight:700;letter-spacing:-.16px}
.m-x{width:24px;height:24px;border-radius:6px;color:var(--text-3);font-size:13px;
  display:flex;align-items:center;justify-content:center}
.m-x:hover{background:#f1f1f4}
.m-sect{padding:20px 24px 8px;display:flex;flex-direction:column;gap:8px}
.m-sect .lbl{font-size:12px;font-weight:500;color:var(--text-2)}
.field{height:46px;border:1.5px solid var(--accent);border-radius:9px;background:#fff;
  display:flex;align-items:center;padding:0 14px}
.field input{border:0;outline:0;flex:1;font-size:14.5px;color:var(--text);font-family:inherit;background:transparent}
.hint{font-size:11.5px;color:var(--text-3)}
.m-prev{padding:12px 24px 4px}
.pv-card{background:var(--bg-subtle);border-radius:10px;padding:14px 16px;
  display:flex;flex-direction:column;gap:8px}
.ok{display:flex;align-items:center;gap:6px}
.ok .mk{width:14px;height:14px;border-radius:7px;background:var(--success-soft);position:relative;flex:none}
.ok .mk i{position:absolute;left:4px;top:4px;width:6px;height:6px;border-radius:3px;background:var(--success)}
.ok span{font-size:11.5px;font-weight:600;color:var(--success)}
.pv-card .ttl{font-size:13.5px;font-weight:600;line-height:19px}
.pv-card .meta{font-size:11.5px;color:var(--text-2)}
.m-cls{padding:14px 24px 8px;display:flex;flex-direction:column;gap:10px}
.cls-head{display:flex;align-items:center;gap:8px}
.cls-head b{font-size:12.5px;font-weight:600}
.opt{display:flex;align-items:center;justify-content:space-between;border:1px solid var(--border);
  border-radius:9px;padding:12px 14px;background:#fff;cursor:pointer}
.opt.sel{border:1.5px solid var(--accent);background:var(--accent-soft)}
.opt .l{display:flex;align-items:center;gap:10px}
.opt .sq{width:10px;height:10px;border-radius:3px;background:var(--accent);flex:none}
.opt .nm{font-size:13.5px;font-weight:600;color:var(--text)}
.opt.sel .nm{color:var(--accent)}
.opt .rec{background:var(--accent);border-radius:3px;padding:1px 6px;
  font-size:9px;font-weight:700;color:#fff}
.opt .sc-v{font-size:12px;font-weight:600;color:var(--text-3)}
.opt.sel .sc-v{color:var(--accent)}
.skip-cls{font-size:11.5px;font-weight:500;color:var(--text-3);padding-top:2px;align-self:flex-start}
.skip-cls:hover{color:var(--text-2)}
.m-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:16px 24px 20px}
.btn-cancel{border:1px solid var(--border);border-radius:8px;padding:10px 16px;
  font-size:13px;font-weight:500;color:var(--text-2)}
.btn-cancel:hover{background:#f1f1f4}
.btn-save{background:var(--accent);border-radius:8px;padding:10px 18px;
  font-size:13px;font-weight:600;color:#fff}
.btn-save:hover{background:#4338ca}
`;

/* ── Mock 데이터 (엔진 응답 형태) ───────────────────────────────────────── */
const MOCK_PROJECTS = [
  { id: "fl", name: "FL Privacy", count: 8,
    description: "Federated learning에서 secure aggregation·differential privacy로 클라이언트 데이터를 보호하는 연구." },
  { id: "adv", name: "Adversarial Robustness", count: 12 },
  { id: "od", name: "Object Detection", count: 6 },
];

const MOCK_PAPERS = [
  { id: "1602.05629", title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
    authors: "McMahan et al.", authorsFull: "H. Brendan McMahan, Eider Moore, Daniel Ramage, Seth Hampson, Blaise Agüera y Arcas",
    year: 2016, project: "fl",
    summary: {
      "TL;DR": "수천 대의 분산 기기에서 원본 데이터를 모으지 않고, 각 기기의 모델 업데이트만 평균내어 공유 모델을 학습하는 Federated Averaging(FedAvg)을 제안한다.",
      "핵심 기여": "통신 비용을 10~100배 줄이면서 중앙 집중 학습에 준하는 정확도를 달성. 프라이버시 보존 분산 학습의 기반.",
      "방법": "로컬 SGD로 여러 epoch 학습 후 가중치를 서버가 평균. 비IID·불균형 데이터에서도 견고.",
      "결과·한계": "MNIST·언어모델에서 통신 라운드 대폭 감소. 단 클라이언트 이질성이 크면 수렴이 느려질 수 있음.",
    } },
  { id: "1412.6572", title: "Explaining and Harnessing Adversarial Examples",
    authors: "Goodfellow et al.", year: 2014, project: "adv" },
  { id: "1506.02640", title: "You Only Look Once: Unified, Real-Time Object Detection",
    authors: "Redmon et al.", year: 2015, project: "od" },
  { id: "1906.08935", title: "Deep Leakage from Gradients",
    authors: "Zhu et al.", year: 2019, project: "fl" },
  { id: "1706.06083", title: "Towards Deep Learning Models Resistant to Adversarial Attacks",
    authors: "Madry et al.", year: 2017, project: "adv" },
  { id: "1812.06127", title: "Federated Optimization in Heterogeneous Networks",
    authors: "Li et al.", year: 2018, project: null },
];

const MOCK_SEARCH = {
  query: "privacy preserving distributed training",
  total: 18,
  results: [
    { rank: 1, title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
      authors: "McMahan et al.", year: 2016, project: "fl", score: 0.94,
      why: "'분산 학습 + 프라이버시' 의미가 federated learning과 강하게 일치" },
    { rank: 2, title: "Federated Optimization in Heterogeneous Networks",
      authors: "Li et al.", year: 2018, project: null, score: 0.88,
      why: "비IID 분산 최적화 — 쿼리의 'distributed training'과 근접" },
    { rank: 3, title: "Deep Leakage from Gradients",
      authors: "Zhu et al.", year: 2019, project: "fl", score: 0.81,
      why: "'privacy' 키워드 + 그래디언트 유출이라는 의미 매칭" },
    { rank: 4, title: "Practical Secure Aggregation for Privacy-Preserving ML",
      authors: "Bonawitz et al.", year: 2017, project: null, score: 0.76,
      why: "secure aggregation — 'privacy preserving' 직접 매칭" },
  ],
};

const MOCK_PROJECT_DETAIL = {
  fl: {
    recommendations: [
      { title: "Practical Secure Aggregation for Privacy-Preserving Machine Learning",
        authors: "Bonawitz et al.", year: 2017, sim: 0.89 },
      { title: "Differentially Private Federated Learning: A Client Level Perspective",
        authors: "Geyer et al.", year: 2017, sim: 0.84 },
    ],
    papers: [
      { title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
        authors: "McMahan et al.", year: 2016, note: "FedAvg — 내 baseline 비교 대상" },
      { title: "Deep Leakage from Gradients", authors: "Zhu et al.", year: 2019,
        note: "그래디언트만으로 원본 복원 — 위협 모델 근거" },
      { title: "Federated Learning with Differential Privacy: Algorithms and Performance Analysis",
        authors: "Wei et al.", year: 2019, note: null },
    ],
  },
};

const MOCK_INGEST = {
  paper: { id: "1602.05629", title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
    authors: "McMahan et al.", year: 2016 },
  classifications: [
    { project: "fl", name: "FL Privacy", score: 0.91, recommended: true },
    { project: "adv", name: "Adversarial Robustness", score: 0.32, recommended: false },
  ],
};

/* ── API 레이어 (mock ↔ 실제 엔진 전환) ─────────────────────────────────── */
const api = {
  async listProjects() {
    if (effectiveMock) return MOCK_PROJECTS;
    return (await engineFetch(`/projects`)).json();
  },
  async listPapers(projectId) {
    if (effectiveMock) return projectId ? MOCK_PAPERS.filter(p => p.project === projectId) : MOCK_PAPERS;
    const q = projectId ? `?project_id=${projectId}` : "";
    return (await engineFetch(`/papers${q}`)).json();
  },
  async search(query) {
    if (effectiveMock) return MOCK_SEARCH;
    return (await engineFetch(`/search`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    })).json();
  },
  async projectDetail(projectId) {
    if (effectiveMock) return MOCK_PROJECT_DETAIL[projectId] || { recommendations: [], papers: [] };
    return (await engineFetch(`/projects/${projectId}`)).json();
  },
  async ingest(arxivId) {
    if (effectiveMock) return MOCK_INGEST;
    return (await engineFetch(`/papers/ingest`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ arxiv_id: arxivId }),
    })).json();
  },
};

const projName = (id) => MOCK_PROJECTS.find(p => p.id === id)?.name;

/* ── 공유 컴포넌트 ──────────────────────────────────────────────────────── */
/* ── 스플래시 / 엔진·모델 상태 (B3·B5) ─────────────────────────────────────── */
function Splash({ error, modelError, onRetry, phase }) {
  // 로딩 단계별 문구 (A5): 엔진 시작 → 모델 다운로드/로딩
  const loadingText = phase === "downloading"
    ? { t: "모델을 다운로드하는 중…", s: "최초 실행 시 임베딩 모델(약 500MB)을 내려받습니다. 잠시 걸릴 수 있어요." }
    : phase === "loading"
    ? { t: "모델을 로딩하는 중…", s: "임베딩 모델을 메모리에 올리는 중입니다." }
    : { t: "엔진을 시작하는 중…", s: "잠시만 기다려 주세요." };

  const isErr = error || modelError;
  const errText = modelError
    ? { t: "모델 준비 실패", s: "임베딩 모델을 내려받지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요." }
    : { t: "엔진 시작 실패", s: "엔진이 제한 시간 내에 응답하지 않았습니다. 다시 시도해 주세요." };

  return (
    <div className="tess">
      <style>{CSS}</style>
      <div className="tess-wrap">
        <div className="window" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ textAlign: "center", padding: 40, maxWidth: 360 }}>
            <div className="logo-mark" style={{ margin: "0 auto 18px" }}><i /><i /></div>
            {!isErr ? (
              <>
                <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>{loadingText.t}</div>
                <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6 }}>{loadingText.s}</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>{errText.t}</div>
                <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6 }}>{errText.s}</div>
                <button
                  onClick={onRetry}
                  style={{
                    marginTop: 18, padding: "9px 20px", borderRadius: 8,
                    background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600,
                  }}
                >
                  재시도
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── API 키 최소 입력 (B4, S2) ─────────────────────────────────────────────
   키체인·환경에 키가 없을 때만 표시. 입력값은 이 컴포넌트 로컬 state에만 잠시 머물고
   invoke('set_api_key')로 전달 후 즉시 클리어 — console·영구 state·DOM 텍스트 노출 금지. */
function KeyPrompt({ onSaved }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  async function submit(e) {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true); setErr(null);
    try {
      await invoke("set_api_key", { key });   // 키체인 저장 + 엔진 재spawn
      setKey("");                               // 입력값 즉시 클리어
      onSaved();                                // 재부팅 → 재폴링
    } catch {
      setErr("키 저장에 실패했습니다. 다시 시도해 주세요.");   // 키 값 미포함
      setBusy(false);
    }
  }

  return (
    <div className="tess">
      <style>{CSS}</style>
      <div className="tess-wrap">
        <div className="window" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <form onSubmit={submit} style={{ textAlign: "center", padding: 40, width: 420, maxWidth: "90%" }}>
            <div className="logo-mark" style={{ margin: "0 auto 18px" }}><i /><i /></div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text)" }}>Anthropic API 키가 필요합니다</div>
            <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 6, marginBottom: 18 }}>
              키는 OS 키체인에 안전하게 저장됩니다. 요약·번역 등 클라우드 LLM 기능에 사용됩니다.
            </div>
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-ant-..."
              value={key}
              onChange={(e) => setKey(e.target.value)}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: "1px solid var(--border)", fontSize: 13, outline: "none",
              }}
            />
            {err && <div style={{ color: "#c0392b", fontSize: 12, marginTop: 8 }}>{err}</div>}
            <button
              type="submit"
              disabled={busy || !key.trim()}
              style={{
                marginTop: 16, padding: "9px 20px", borderRadius: 8, width: "100%",
                background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600,
                opacity: busy || !key.trim() ? 0.5 : 1,
              }}
            >
              {busy ? "저장 중…" : "저장하고 시작"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/* ── 엔진 상태 배지: LLM 전송 대상 상시 노출 (S6 / S1.2 예고) ──────────────── */
function EngineBadge({ health }) {
  if (!health) return null;
  const provider = health.llm_provider === "cloud" ? "클라우드 LLM"
    : health.llm_provider === "ollama" ? "로컬 Ollama"
    : (health.llm_provider || "?");
  return (
    <div
      title="LLM 요청이 나가는 대상 (상시 노출)"
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "8px 10px", margin: "0 0 8px", borderRadius: 8,
        background: "var(--chip)", fontSize: 12, color: "var(--text-2)",
      }}
    >
      <span style={{
        width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
        background: health.real_model ? "var(--success)" : "var(--text-3)",
      }} />
      <span>{provider} · {health.real_model ? "실제 모델" : "스텁"}</span>
    </div>
  );
}

function Sidebar({ view, projectId, onNav, onProject, onAdd, health }) {
  return (
    <aside className="sidebar">
      <div className="logo">
        <div className="logo-mark"><i /><i /></div>
        <span className="logo-name">Tesserasera</span>
      </div>
      <div className="sb-gap" />
      <button className={`nav${view === "search" ? " active" : ""}`} onClick={() => onNav("search")}>
        <span className="ico" /><span>검색</span>
      </button>
      <button className={`nav${view === "library" ? " active" : ""}`} onClick={() => onNav("library")}>
        <span className="ico" /><span>라이브러리</span>
      </button>
      <button className={`nav${view === "project" ? " active" : ""}`} onClick={() => onNav("project")}>
        <span className="ico" /><span>프로젝트</span>
      </button>
      <div className="sb-gap lg" />
      <div className="proj-label">PROJECTS</div>
      {MOCK_PROJECTS.map(p => (
        <button key={p.id}
          className={`proj${view === "project" && projectId === p.id ? " active" : ""}`}
          onClick={() => onProject(p.id)}>
          <span className="l"><span className="dot" /><span className="nm">{p.name}</span></span>
          <span className="ct">{p.count}</span>
        </button>
      ))}
      <div className="spacer" />
      <EngineBadge health={health} />
      <button className="addbtn" onClick={onAdd}>+&nbsp;&nbsp;논문 추가</button>
    </aside>
  );
}

function Chip({ children }) { return <span className="chip">{children}</span>; }

/* ── 라이브러리 화면 ────────────────────────────────────────────────────── */
function LibraryScreen() {
  const [selId, setSelId] = useState(MOCK_PAPERS[0].id);
  const sel = MOCK_PAPERS.find(p => p.id === selId);
  return (
    <div className="main">
      <div className="header">
        <div className="h-title"><h1>라이브러리</h1><span className="cnt">24편</span></div>
        <div className="sort">최근 추가순</div>
      </div>
      <div className="lib-body">
        <div className="paperlist">
          {MOCK_PAPERS.map(p => (
            <div key={p.id} className={`row${p.id === selId ? " sel" : ""}`} onClick={() => setSelId(p.id)}>
              <div className="ttl">{p.title}</div>
              <div className="meta">{p.authors} · {p.year} · arXiv</div>
              {p.project && <div><Chip>{projName(p.project)}</Chip></div>}
            </div>
          ))}
        </div>
        <div className="detail">
          <div className="d-title">{sel.title}</div>
          <div className="d-auth">{sel.authorsFull || sel.authors} · {sel.year}</div>
          <div className="d-actions">
            <a className="d-link" href={`https://arxiv.org/abs/${sel.id}`} target="_blank" rel="noreferrer">원문 보기 ↗</a>
            {sel.project && <span className="d-tchip">{projName(sel.project)}</span>}
          </div>
          <div className="divider" />
          <div className="sum-head"><b>AI 요약</b><span className="badge">Claude</span></div>
          {sel.summary
            ? Object.entries(sel.summary).map(([k, v]) => (
                <div className="sum" key={k}><div className="lbl">{k}</div><div className="txt">{v}</div></div>))
            : <div className="sum"><div className="txt" style={{ color: "var(--text-3)" }}>요약이 아직 없습니다.</div></div>}
        </div>
      </div>
    </div>
  );
}

/* ── 검색 화면 ──────────────────────────────────────────────────────────── */
function SearchScreen() {
  const [query, setQuery] = useState(MOCK_SEARCH.query);
  const data = MOCK_SEARCH; // 실제: api.search(query) 결과
  return (
    <div className="main">
      <div className="search-top">
        <div className="searchbar">
          <span className="mag" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="자연어로 검색…" />
        </div>
        <div className="search-meta">
          <span className="a">의미 + 키워드 하이브리드 검색</span>
          <span className="sep" />
          <span className="b">{data.total}개 결과</span>
        </div>
      </div>
      <div className="results">
        {data.results.map(r => {
          const top = r.rank === 1;
          return (
            <div key={r.rank} className={`result${top ? " top" : ""}`}>
              <div className="rk">{r.rank}</div>
              <div className="col">
                <div className="ttl">{r.title}</div>
                <div className="meta">{r.authors} · {r.year} · arXiv</div>
                <div className="why"><span className="k">왜</span><span className="v">{r.why}</span></div>
                {r.project && <div><Chip>{projName(r.project)}</Chip></div>}
              </div>
              <div className="sc">
                <div className="val">{r.score.toFixed(2)}</div>
                <div className="track"><div className="fill" style={{ width: `${r.score * 120}px` }} /></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── 프로젝트 화면 ──────────────────────────────────────────────────────── */
function ProjectScreen({ projectId }) {
  const proj = MOCK_PROJECTS.find(p => p.id === projectId) || MOCK_PROJECTS[0];
  const detail = MOCK_PROJECT_DETAIL[proj.id] || { recommendations: [], papers: [] };
  return (
    <div className="main">
      <div className="proj-header">
        <div className="top">
          <span className="sq" /><h1>{proj.name}</h1><span className="cnt">{proj.count}편</span>
        </div>
        {proj.description && <div className="desc">{proj.description}</div>}
      </div>
      <div className="proj-body">
        {detail.recommendations.length > 0 && (
          <div className="rec-banner">
            <div className="rec-head"><b>이 프로젝트에 추가할 만한 논문</b><span className="pill-ai">AI 추천</span></div>
            <div className="rec-cards">
              {detail.recommendations.map((r, i) => (
                <div className="rec-card" key={i}>
                  <div className="ttl">{r.title}</div>
                  <div className="meta">{r.authors} · {r.year}</div>
                  <div className="rec-foot">
                    <div className="sim"><span className="k">유사도</span><span className="v">{r.sim.toFixed(2)}</span></div>
                    <div className="acts">
                      <button className="btn-skip">나중에</button>
                      <button className="btn-add">+ 추가</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="list-label">이 프로젝트의 논문</div>
        {detail.papers.map((p, i) => (
          <div className="prow" key={i}>
            <div className="ttl">{p.title}</div>
            <div className="meta">{p.authors} · {p.year}</div>
            {p.note && <div className="note"><span className="k">메모</span><span className="v">{p.note}</span></div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── 논문 추가 모달 ─────────────────────────────────────────────────────── */
function AddPaperModal({ onClose }) {
  const [id, setId] = useState("1602.05629");
  const data = MOCK_INGEST; // 실제: api.ingest(id) 결과
  const [picked, setPicked] = useState(data.classifications.find(c => c.recommended)?.project);
  const pickedName = data.classifications.find(c => c.project === picked)?.name;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="m-head"><h2>논문 추가</h2><button className="m-x" onClick={onClose}>✕</button></div>
        <div className="divider" />
        <div className="m-sect">
          <div className="lbl">arXiv ID 또는 URL</div>
          <div className="field"><input value={id} onChange={e => setId(e.target.value)} /></div>
          <div className="hint">예: 1602.05629&nbsp;&nbsp;또는&nbsp;&nbsp;arxiv.org/abs/1602.05629</div>
        </div>
        <div className="m-prev">
          <div className="pv-card">
            <div className="ok"><span className="mk"><i /></span><span>arXiv에서 수집 완료</span></div>
            <div className="ttl">{data.paper.title}</div>
            <div className="meta">{data.paper.authors} · {data.paper.year}</div>
          </div>
        </div>
        <div className="m-cls">
          <div className="cls-head"><b>어느 프로젝트에 넣을까요?</b><span className="pill-ai">AI 분류</span></div>
          {data.classifications.map(c => (
            <div key={c.project} className={`opt${picked === c.project ? " sel" : ""}`} onClick={() => setPicked(c.project)}>
              <div className="l">
                <span className="sq" /><span className="nm">{c.name}</span>
                {c.recommended && <span className="rec">추천</span>}
              </div>
              <span className="sc-v">{c.score.toFixed(2)}</span>
            </div>
          ))}
          <button className="skip-cls" onClick={() => setPicked(null)}>나중에 분류 (라이브러리에만 저장)</button>
        </div>
        <div className="m-foot">
          <button className="btn-cancel" onClick={onClose}>취소</button>
          <button className="btn-save" onClick={onClose}>{picked ? `${pickedName}에 저장` : "라이브러리에 저장"}</button>
        </div>
      </div>
    </div>
  );
}

/* ── App 셸 ─────────────────────────────────────────────────────────────── */
export default function TesseraseraApp() {
  const [view, setView] = useState("library");      // library | search | project
  const [projectId, setProjectId] = useState("fl");
  const [modal, setModal] = useState(false);

  // 부팅 상태: "loading" | "needkey" | "ready" | "error" | "modelerror"
  const [boot, setBoot] = useState(effectiveMock ? "ready" : "loading");
  const [phase, setPhase] = useState("engine");   // engine|downloading|loading — 스플래시 문구
  const [health, setHealth] = useState(null);
  const [attempt, setAttempt] = useState(0);       // 재시도 트리거

  useEffect(() => {
    if (effectiveMock) return;   // 브라우저 단독 dev: 엔진 부팅 없이 mock
    let cancelled = false;

    (async () => {
      setBoot("loading"); setPhase("engine");
      // 1) Rust에서 엔진 URL·토큰 수신 (토큰은 engineCfg에만 저장, 로깅 금지)
      try {
        const info = await invoke("get_engine_info");
        engineCfg.baseUrl = info.base_url;
        engineCfg.token = info.token;
      } catch {
        if (!cancelled) setBoot("error");   // command 실패 → 에러 상태
        return;
      }
      // 2) 엔진 첫 접촉 대기 (상한: HEALTH_TIMEOUT_MS)
      const engineDeadline = Date.now() + HEALTH_TIMEOUT_MS;
      let contacted = false;
      let modelDeadline = 0;
      while (!cancelled) {
        try {
          const res = await engineFetch("/health");
          if (res.ok) {
            const h = await res.json();
            if (cancelled) return;
            setHealth(h);
            // 3) API 키 확인 (B4) — 최초 접촉 시 1회
            if (!contacted) {
              let hasKey = true;
              try { hasKey = await invoke("api_key_present"); } catch { hasKey = false; }
              if (!hasKey) { if (!cancelled) setBoot("needkey"); return; }
              contacted = true;
              modelDeadline = Date.now() + MODEL_TIMEOUT_MS;
            }
            // 4) 모델 준비 대기 (A5): downloading|loading 표시, ready→메인, error→재시도
            const ms = h.model_status;
            if (ms === "ready") { if (!cancelled) setBoot("ready"); return; }
            if (ms === "error") { if (!cancelled) setBoot("modelerror"); return; }
            if (!cancelled) setPhase(ms === "downloading" ? "downloading" : "loading");
            if (Date.now() >= modelDeadline) { if (!cancelled) setBoot("error"); return; }
          }
        } catch {
          /* 엔진 미기동(연결 거부) — 재시도 */
        }
        if (!contacted && Date.now() >= engineDeadline) {
          if (!cancelled) setBoot("error");
          return;
        }
        await new Promise(r => setTimeout(r, HEALTH_INTERVAL_MS));
      }
    })();

    return () => { cancelled = true; };
  }, [attempt]);

  async function retryModel() {
    try { await engineFetch("/model/retry", { method: "POST" }); } catch { /* ignore */ }
    setAttempt(a => a + 1);
  }

  if (boot === "loading") return <Splash phase={phase} />;
  if (boot === "error") return <Splash error onRetry={() => setAttempt(a => a + 1)} />;
  if (boot === "modelerror") return <Splash modelError onRetry={retryModel} />;
  if (boot === "needkey") return <KeyPrompt onSaved={() => setAttempt(a => a + 1)} />;

  return (
    <div className="tess">
      <style>{CSS}</style>
      <div className="tess-wrap">
        <div className="window">
          <Sidebar
            view={view} projectId={projectId}
            onNav={setView}
            onProject={(id) => { setProjectId(id); setView("project"); }}
            onAdd={() => setModal(true)}
            health={health}
          />
          {view === "library" && <LibraryScreen />}
          {view === "search" && <SearchScreen />}
          {view === "project" && <ProjectScreen projectId={projectId} />}
          {modal && <AddPaperModal onClose={() => setModal(false)} />}
        </div>
      </div>
    </div>
  );
}
