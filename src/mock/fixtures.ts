/**
 * 개발용 mock 픽스처.
 *
 * 모양은 `docs/API명세.md`의 응답 shape 그대로 — `api.ts`의 USE_MOCK 경로에서 사용.
 * 콘텐츠는 참조 UI(TesseraseraApp.jsx)의 데이터를 API 스키마로 이관했다.
 * 상태 화면 테스트를 위해 summary_status·embed_status를 done/processing/failed로 섞고,
 * summary가 null인 논문도 포함한다.
 */

import type {
  ClassificationResponse,
  IngestResponse,
  Link,
  Paper,
  PaperListItem,
  Project,
  ProjectDetail,
  ProjectRef,
  SearchResponse,
} from "../types";

/* ── 프로젝트 (projects.id = UUID, 데이터모델 §7-1) ─────────────────────── */

const PID = {
  fl: "9a3e1c7b-2f4d-4b8a-9e12-1c0f5a6d3b21",
  adv: "2d7c6b5a-8e91-4f3c-a1b2-c3d4e5f60718",
  od: "7e4d1a9c-3b6f-42e8-8c5d-0a1b2c3d4e5f",
} as const;

const REF = {
  fl: { id: PID.fl, name: "FL Privacy" },
  adv: { id: PID.adv, name: "Adversarial Robustness" },
  od: { id: PID.od, name: "Object Detection" },
} satisfies Record<string, ProjectRef>;

export const projects: Project[] = [
  {
    id: PID.fl,
    name: "FL Privacy",
    description:
      "Federated learning에서 secure aggregation·differential privacy로 클라이언트 데이터를 보호하는 연구.",
    color: "#4f46e5",
    count: 8,
  },
  { id: PID.adv, name: "Adversarial Robustness", color: "#168d59", count: 12 },
  { id: PID.od, name: "Object Detection", color: "#b45309", count: 6 },
];

/* ── 논문 상세 (GET /papers/{id}) ──────────────────────────────────────── */
/* 상태를 의도적으로 섞음: done / processing / failed / pending, summary null 포함 */

export const paperDetails: Record<string, Paper> = {
  // done/done — 완전한 요약 보유
  "1602.05629": {
    id: "1602.05629",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1602.05629",
    pdf_path: null,
    title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
    authors: "McMahan et al.",
    authors_full:
      "H. Brendan McMahan, Eider Moore, Daniel Ramage, Seth Hampson, Blaise Agüera y Arcas",
    year: 2016,
    abstract:
      "We present a practical method for the federated learning of deep networks based on iterative model averaging…",
    summary: {
      tldr:
        "수천 대의 분산 기기에서 원본 데이터를 모으지 않고, 각 기기의 모델 업데이트만 평균내어 공유 모델을 학습하는 Federated Averaging(FedAvg)을 제안한다.",
      contribution:
        "통신 비용을 10~100배 줄이면서 중앙 집중 학습에 준하는 정확도를 달성. 프라이버시 보존 분산 학습의 기반.",
      method:
        "로컬 SGD로 여러 epoch 학습 후 가중치를 서버가 평균. 비IID·불균형 데이터에서도 견고.",
      results:
        "MNIST·언어모델에서 통신 라운드 대폭 감소. 단 클라이언트 이질성이 크면 수렴이 느려질 수 있음.",
      model: "claude-sonnet-4-6",
      generated_at: "2026-07-05T09:12:44Z",
    },
    summary_status: "done",
    embed_status: "done",
    embed_source: "abstract",
    projects: [REF.fl],
    created_at: "2026-07-05T09:12:00Z",
    updated_at: "2026-07-05T09:12:45Z",
  },

  // done/done — adv
  "1412.6572": {
    id: "1412.6572",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1412.6572",
    pdf_path: null,
    title: "Explaining and Harnessing Adversarial Examples",
    authors: "Goodfellow et al.",
    authors_full: "Ian J. Goodfellow, Jonathon Shlens, Christian Szegedy",
    year: 2014,
    abstract:
      "Several machine learning models, including neural networks, consistently misclassify adversarial examples…",
    summary: {
      tldr:
        "신경망의 취약성이 비선형성이 아니라 고차원 공간의 선형적 성질에서 비롯된다고 설명하고, FGSM으로 적대적 예제를 값싸게 생성한다.",
      contribution: "적대적 예제의 원인을 선형성으로 재해석하고, 적대적 학습으로 견고성을 높인다.",
      method: "손실의 그래디언트 부호 방향으로 입력을 한 스텝 섭동(Fast Gradient Sign Method).",
      results: "MNIST에서 오분류 유도가 매우 쉬우며, 적대적 학습이 정칙화 효과를 냄.",
      model: "claude-sonnet-4-6",
      generated_at: "2026-07-04T14:03:10Z",
    },
    summary_status: "done",
    embed_status: "done",
    embed_source: "abstract",
    projects: [REF.adv],
    created_at: "2026-07-04T14:02:00Z",
    updated_at: "2026-07-04T14:03:11Z",
  },

  // summary processing / embed done — 요약 아직 생성 중 → summary null
  "1506.02640": {
    id: "1506.02640",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1506.02640",
    pdf_path: null,
    title: "You Only Look Once: Unified, Real-Time Object Detection",
    authors: "Redmon et al.",
    authors_full: "Joseph Redmon, Santosh Divvala, Ross Girshick, Ali Farhadi",
    year: 2015,
    abstract:
      "We present YOLO, a new approach to object detection framed as a single regression problem…",
    summary: null,
    summary_status: "processing",
    embed_status: "done",
    embed_source: "abstract",
    projects: [REF.od],
    created_at: "2026-07-06T08:40:00Z",
    updated_at: "2026-07-06T08:40:20Z",
  },

  // summary failed / embed done — 요약 실패 → summary null (재생성 대상)
  "1906.08935": {
    id: "1906.08935",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1906.08935",
    pdf_path: null,
    title: "Deep Leakage from Gradients",
    authors: "Zhu et al.",
    authors_full: "Ligeng Zhu, Zhijian Liu, Song Han",
    year: 2019,
    abstract:
      "Exchanging gradients is a widely used method in modern multi-node machine learning systems…",
    summary: null,
    summary_status: "failed",
    embed_status: "done",
    embed_source: "abstract",
    projects: [REF.fl],
    created_at: "2026-07-03T11:20:00Z",
    updated_at: "2026-07-03T11:21:05Z",
  },

  // PDF 업로드 예시: summary done / embed processing
  "e2b9f4a1-6c3d-4a8e-b1f7-2d5c9a0e3f88": {
    id: "e2b9f4a1-6c3d-4a8e-b1f7-2d5c9a0e3f88",
    source_type: "pdf",
    source_url: null,
    pdf_path: "/Users/researcher/papers/madry_pgd.pdf",
    title: "Towards Deep Learning Models Resistant to Adversarial Attacks",
    authors: "Madry et al.",
    authors_full:
      "Aleksander Madry, Aleksandar Makelov, Ludwig Schmidt, Dimitris Tsipras, Adrian Vladu",
    year: 2017,
    abstract:
      "We study the adversarial robustness of neural networks through the lens of robust optimization…",
    summary: {
      tldr: "적대적 견고성을 min-max 강건 최적화로 정식화하고, PGD를 1차 공격의 보편 상한으로 제시한다.",
      contribution: "PGD 적대적 학습이 광범위한 1차 공격에 견고한 모델을 만든다는 것을 보인다.",
      method: "투영 경사 상승(PGD)으로 내부 최대화를 근사하며 강건 최적화 문제를 학습.",
      results: "MNIST·CIFAR-10에서 강건 정확도를 크게 개선. 계산 비용이 큼.",
      model: "claude-sonnet-4-6",
      generated_at: "2026-07-02T16:50:00Z",
    },
    summary_status: "done",
    embed_status: "processing",
    embed_source: "first_chunk",
    projects: [REF.adv],
    created_at: "2026-07-02T16:48:00Z",
    updated_at: "2026-07-02T16:50:01Z",
  },

  // 방금 수집됨: 둘 다 pending / summary null / 미연결
  "1812.06127": {
    id: "1812.06127",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1812.06127",
    pdf_path: null,
    title: "Federated Optimization in Heterogeneous Networks",
    authors: "Li et al.",
    authors_full: "Tian Li, Anit Kumar Sahu, Manzil Zaheer, Maziar Sanjabi, Ameet Talwalkar, Virginia Smith",
    year: 2018,
    abstract:
      "Federated Learning is a distributed learning paradigm with two key challenges: heterogeneity…",
    summary: null,
    summary_status: "pending",
    embed_status: "pending",
    embed_source: null,
    projects: [],
    created_at: "2026-07-06T09:05:00Z",
    updated_at: "2026-07-06T09:05:00Z",
  },
};

/* ── 논문 목록 (GET /papers) — 상세에서 경량 필드만 투영 ─────────────────── */

const toListItem = (p: Paper): PaperListItem => ({
  id: p.id,
  source_type: p.source_type,
  title: p.title,
  authors: p.authors,
  year: p.year,
  projects: p.projects,
  summary_status: p.summary_status,
  embed_status: p.embed_status,
  created_at: p.created_at,
});

export const papers: PaperListItem[] = Object.values(paperDetails).map(toListItem);

/* ── 검색 (POST /search) ───────────────────────────────────────────────── */

export const search: SearchResponse = {
  query: "privacy preserving distributed training",
  total: 18,
  results: [
    {
      rank: 1,
      paper_id: "1602.05629",
      title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
      authors: "McMahan et al.",
      year: 2016,
      project: REF.fl,
      score: 0.94,
      why: "'분산 학습 + 프라이버시' 의미가 federated learning과 강하게 일치",
    },
    {
      rank: 2,
      paper_id: "1812.06127",
      title: "Federated Optimization in Heterogeneous Networks",
      authors: "Li et al.",
      year: 2018,
      project: null,
      score: 0.88,
      why: "비IID 분산 최적화 — 쿼리의 'distributed training'과 근접",
    },
    {
      rank: 3,
      paper_id: "1906.08935",
      title: "Deep Leakage from Gradients",
      authors: "Zhu et al.",
      year: 2019,
      project: REF.fl,
      score: 0.81,
      why: "'privacy' 키워드 + 그래디언트 유출이라는 의미 매칭",
    },
    {
      rank: 4,
      paper_id: "1611.04482",
      title: "Practical Secure Aggregation for Privacy-Preserving Machine Learning",
      authors: "Bonawitz et al.",
      year: 2017,
      project: null,
      score: 0.76,
      why: "secure aggregation — 'privacy preserving' 직접 매칭",
    },
  ],
};

/* ── 수집 (POST /papers/ingest) ─────────────────────────────────────────── */
/* 방금 접수된 논문(summary/embed pending). 실제 계약대로 {paper, duplicate}.
   폴링(getPaper)은 같은 id의 done 상세(paperDetails["1602.05629"])로 진행되고,
   분류는 getClassification(아래 classification)이 embed done 시 반환한다. */

export const ingest: IngestResponse = {
  paper: {
    id: "1602.05629",
    source_type: "arxiv",
    source_url: "https://arxiv.org/abs/1602.05629",
    pdf_path: null,
    title: "Communication-Efficient Learning of Deep Networks from Decentralized Data",
    authors: "McMahan et al.",
    authors_full:
      "H. Brendan McMahan, Eider Moore, Daniel Ramage, Seth Hampson, Blaise Agüera y Arcas",
    year: 2016,
    abstract:
      "We present a practical method for the federated learning of deep networks based on iterative model averaging…",
    summary: null,
    summary_status: "pending",
    embed_status: "pending",
    embed_source: null,
    projects: [],
    created_at: "2026-07-06T09:10:00Z",
    updated_at: "2026-07-06T09:10:00Z",
  },
  duplicate: false,
};

/* GET /papers/{id}/classification — embed done 시 top-2 추천 */
export const classification: ClassificationResponse = {
  ready: true,
  classifications: [
    { project_id: PID.fl, name: "FL Privacy", score: 0.91, recommended: true },
    { project_id: PID.adv, name: "Adversarial Robustness", score: 0.32, recommended: false },
  ],
};

/* POST /papers/{id}/link — mock 링크 생성 응답 */
export function makeLink(paperId: string, projectId: string, rationale: string | null): Link {
  return {
    id: Math.floor(Math.random() * 1e6),
    paper_id: paperId,
    project_id: projectId,
    rationale,
    relevance_section: null,
    created_at: new Date().toISOString(),
  };
}

/* ── 프로젝트 상세 (GET /projects/{id}) ────────────────────────────────── */

export const projectDetail: Record<string, ProjectDetail> = {
  [PID.fl]: {
    project: projects[0],
    recommendations: [
      {
        paper_id: "1611.04482",
        title: "Practical Secure Aggregation for Privacy-Preserving Machine Learning",
        authors: "Bonawitz et al.",
        year: 2017,
        sim: 0.89,
      },
      {
        paper_id: "1712.07557",
        title: "Differentially Private Federated Learning: A Client Level Perspective",
        authors: "Geyer et al.",
        year: 2017,
        sim: 0.84,
      },
    ],
    papers: [
      {
        ...toListItem(paperDetails["1602.05629"]),
        link: {
          id: 12,
          paper_id: "1602.05629",
          project_id: PID.fl,
          rationale: "FedAvg — 내 baseline 비교 대상",
          relevance_section: null,
          created_at: "2026-07-05T09:20:00Z",
        },
      },
      {
        ...toListItem(paperDetails["1906.08935"]),
        link: {
          id: 13,
          paper_id: "1906.08935",
          project_id: PID.fl,
          rationale: "그래디언트만으로 원본 복원 — 위협 모델 근거",
          relevance_section: null,
          created_at: "2026-07-05T09:22:00Z",
        },
      },
    ],
  },

  [PID.adv]: {
    project: projects[1],
    recommendations: [
      {
        paper_id: "1608.04644",
        title: "Towards Evaluating the Robustness of Neural Networks",
        authors: "Carlini & Wagner",
        year: 2016,
        sim: 0.86,
      },
    ],
    papers: [
      {
        ...toListItem(paperDetails["1412.6572"]),
        link: {
          id: 14,
          paper_id: "1412.6572",
          project_id: PID.adv,
          rationale: "FGSM — 적대적 예제의 출발점",
          relevance_section: null,
          created_at: "2026-07-04T14:10:00Z",
        },
      },
      {
        ...toListItem(paperDetails["e2b9f4a1-6c3d-4a8e-b1f7-2d5c9a0e3f88"]),
        link: {
          id: 15,
          paper_id: "e2b9f4a1-6c3d-4a8e-b1f7-2d5c9a0e3f88",
          project_id: PID.adv,
          rationale: "PGD 적대적 학습 — 내 방어 baseline",
          relevance_section: null,
          created_at: "2026-07-02T16:55:00Z",
        },
      },
    ],
  },

  [PID.od]: {
    project: projects[2],
    recommendations: [
      {
        paper_id: "1512.02325",
        title: "SSD: Single Shot MultiBox Detector",
        authors: "Liu et al.",
        year: 2015,
        sim: 0.82,
      },
    ],
    papers: [
      {
        ...toListItem(paperDetails["1506.02640"]),
        link: {
          id: 16,
          paper_id: "1506.02640",
          project_id: PID.od,
          rationale: "YOLO — 단일 단계 검출 대표",
          relevance_section: null,
          created_at: "2026-07-06T08:45:00Z",
        },
      },
    ],
  },
};
