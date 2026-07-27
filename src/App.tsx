/**
 * App — 셸(풀뷰포트). 사이드바 고정 240 + 메인 flex-1.
 *
 * D1: 데이터를 async 셀렉터(api.ts)로 로드한다. 브라우저 dev(effectiveMock)면 mock을
 * 즉시 resolve하고, Tauri면 실제 엔진을 탄다(단 엔진 config 주입은 부트 D2에서).
 * dev 전용 `?state=` 오버라이드로 빈/로딩/검색0건(D-1/D-4/D-5)을 강제 렌더한다.
 */

import { useEffect, useState } from "react";
import {
  engineErrorMessage,
  getHealth,
  getPaper,
  getPapers,
  getProjectDetail,
  getProjects,
  search as searchApi,
} from "./api";
import type {
  Health,
  Paper,
  PaperListItem,
  Project,
  ProjectDetail,
  SearchResponse,
} from "./types";
import Sidebar, { type View } from "./components/Sidebar";
import EmptyState from "./components/EmptyState";
import LibraryScreen from "./screens/LibraryScreen";
import SearchScreen from "./screens/SearchScreen";
import ProjectScreen from "./screens/ProjectScreen";
import AddPaperModal from "./modals/AddPaperModal";

const FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

const EMPTY_SEARCH: SearchResponse = { query: "", total: 0, results: [] };
const SEARCH_DEBOUNCE_MS = 300;

/**
 * dev 전용 상태 미리보기(C4). mock은 동기라 빈/로딩 상태가 자연 발생하지 않으므로
 * `?state=empty|loading|search-empty`로 D-1/D-4/D-5를 강제 렌더해 시각 확인한다.
 * D-2·D-3은 processing/failed 픽스처 논문을 클릭하면 바로 도달하므로 오버라이드 불필요.
 * Phase D에서 실제 async 조건과 연결하며 이 블록은 제거한다.
 */
type StateOverride =
  | "empty"
  | "loading"
  | "search-empty"
  | "detail-loading"
  | "detail-error"
  | "search-error"
  | null;
const OVERRIDES = ["empty", "loading", "search-empty", "detail-loading", "detail-error", "search-error"] as const;
function readStateOverride(): StateOverride {
  if (typeof window === "undefined") return null;
  const s = new URLSearchParams(window.location.search).get("state");
  return (OVERRIDES as readonly string[]).includes(s ?? "") ? (s as StateOverride) : null;
}

export default function App() {
  const override = readStateOverride();

  const [health, setHealth] = useState<Health | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [papers, setPapers] = useState<PaperListItem[]>([]);
  const [loading, setLoading] = useState(override !== "empty" && override !== "search-empty");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [view, setView] = useState<View>(
    override === "search-empty" || override === "search-error" ? "search" : "library",
  );
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectDetail, setProjectDetail] = useState<ProjectDetail | null>(null);
  const [searchData, setSearchData] = useState<SearchResponse>(EMPTY_SEARCH);
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  // D3: 화면별 로딩·에러(+재시도 attempt)
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectError, setProjectError] = useState(false);
  const [projectAttempt, setProjectAttempt] = useState(0);

  const listLoading = loading || override === "loading";
  const searchLoadingEff = searchLoading || override === "loading";

  /* 컬렉션 로드(projects·papers·health). override로 빈/로딩 강제. */
  useEffect(() => {
    if (override === "loading") return; // 스켈레톤 유지(로드 안 함)
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const h = await getHealth().catch(() => null);
        if (cancelled) return;
        setHealth(h);
        if (override === "empty") {
          setProjects([]);
          setPapers([]);
          setLoading(false);
          return;
        }
        const [pr, pa] = await Promise.all([getProjects(), getPapers()]);
        if (cancelled) return;
        setProjects(pr);
        setPapers(pa);
        setSelectedPaperId((cur) => cur ?? pa[0]?.id ?? null);
        setProjectId((cur) => cur ?? pr[0]?.id ?? null);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setLoadError(engineErrorMessage(e));
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [override, attempt]);

  /* 선택 논문 상세(D3: 로딩 스켈레톤·에러). */
  useEffect(() => {
    if (override === "empty" || !selectedPaperId) {
      setSelectedPaper(null);
      setDetailLoading(false);
      setDetailError(false);
      return;
    }
    if (override === "detail-loading") {
      setDetailLoading(true);
      setDetailError(false);
      return;
    }
    if (override === "detail-error") {
      setDetailLoading(false);
      setDetailError(true);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(false);
    getPaper(selectedPaperId)
      .then((p) => {
        if (cancelled) return;
        setSelectedPaper(p);
        setDetailLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDetailError(true);
        setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPaperId, override, detailAttempt]);

  /* 프로젝트 상세(D3: 로딩·에러). */
  useEffect(() => {
    if (view !== "project" || !projectId) return;
    let cancelled = false;
    setProjectLoading(true);
    setProjectError(false);
    getProjectDetail(projectId)
      .then((d) => {
        if (cancelled) return;
        setProjectDetail(d);
        setProjectLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setProjectError(true);
        setProjectLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, projectId, projectAttempt]);

  /* 검색(D5): 입력 디바운스 → POST /search. 로딩·0건·에러 연결. */
  useEffect(() => {
    if (override === "search-empty") {
      setSearchData({ query: "존재하지 않는 쿼리", total: 0, results: [] });
      setSearchLoading(false);
      setSearchError(false);
      return;
    }
    if (view !== "search") return;
    if (override === "search-error") {
      setSearchError(true);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchLoading(true); // 즉시 로딩 피드백(디바운스 동안)
    setSearchError(false);
    const timer = setTimeout(() => {
      searchApi(searchQuery.trim())
        .then((d) => {
          if (cancelled) return;
          setSearchData(d);
          setSearchLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setSearchError(true);
          setSearchLoading(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [view, override, searchQuery, searchAttempt]);

  function handleNav(next: View) {
    if (next === "project" && !projectId && projects[0]) {
      setProjectId(projects[0].id);
    }
    setView(next);
  }

  function handleProject(id: string) {
    setProjectId(id);
    setView("project");
  }

  return (
    <div
      className="flex h-screen w-screen overflow-hidden bg-t-bg text-t-text"
      style={{ fontFamily: FONT_STACK }}
    >
      <Sidebar
        view={view}
        projectId={projectId}
        projects={projects}
        onNav={handleNav}
        onProject={handleProject}
        onAdd={() => setModalOpen(true)}
        health={health}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {loadError ? (
          <EmptyState
            title="데이터를 불러오지 못했어요"
            description={loadError}
            action={{ label: "다시 시도", variant: "outline", onClick: () => setAttempt((a) => a + 1) }}
          />
        ) : (
          <>
            {view === "library" && (
              <LibraryScreen
                papers={papers}
                selectedId={selectedPaperId}
                onSelect={setSelectedPaperId}
                selectedPaper={override === "empty" ? null : selectedPaper}
                onAdd={() => setModalOpen(true)}
                loading={listLoading}
                detailLoading={detailLoading}
                detailError={detailError}
                onRetryDetail={() => setDetailAttempt((a) => a + 1)}
              />
            )}
            {view === "search" && (
              <SearchScreen
                data={searchData}
                query={searchQuery}
                onQueryChange={setSearchQuery}
                loading={searchLoadingEff}
                error={searchError}
                onRetry={() => setSearchAttempt((a) => a + 1)}
              />
            )}
            {view === "project" &&
              (projectError ? (
                <EmptyState
                  title="프로젝트를 불러오지 못했어요"
                  description="네트워크 문제일 수 있어요. 잠시 후 다시 시도해보세요."
                  action={{ label: "다시 시도", variant: "outline", onClick: () => setProjectAttempt((a) => a + 1) }}
                />
              ) : projectLoading && !projectDetail ? (
                <EmptyState title="불러오는 중…" />
              ) : projectDetail ? (
                <ProjectScreen detail={projectDetail} />
              ) : (
                <EmptyState
                  title="프로젝트를 선택하세요"
                  description="왼쪽 PROJECTS 목록에서 프로젝트를 고르세요."
                />
              ))}
          </>
        )}
      </main>

      {modalOpen && (
        <AddPaperModal
          onClose={() => setModalOpen(false)}
          onSaved={(paperId) => {
            // 라이브러리·프로젝트 갱신 후 방금 저장한 논문 선택
            setAttempt((a) => a + 1);
            setProjectAttempt((a) => a + 1);
            setSelectedPaperId(paperId);
          }}
        />
      )}
    </div>
  );
}
