/**
 * App — 셸(풀뷰포트). 사이드바 고정 240 + 메인 flex-1.
 * view(search|library|project) + selectedPaperId + projectId + modal 상태를 들고,
 * effectiveMock 경로에서 api.ts mock 셀렉터로 데이터를 공급한다(실제 엔진은 Phase D).
 */

import { useState } from "react";
import {
  getHealth,
  getPaper,
  getPapers,
  getProjectDetail,
  getProjects,
  search,
} from "./api";
import Sidebar, { type View } from "./components/Sidebar";
import EmptyState from "./components/EmptyState";
import LibraryScreen from "./screens/LibraryScreen";
import SearchScreen from "./screens/SearchScreen";
import ProjectScreen from "./screens/ProjectScreen";
import AddPaperModal from "./modals/AddPaperModal";

const FONT_STACK =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

/**
 * dev 전용 상태 미리보기(C4). mock은 동기라 빈/로딩 상태가 자연 발생하지 않으므로
 * `?state=empty|loading|search-empty`로 D-1/D-4/D-5를 강제 렌더해 시각 확인한다.
 * D-2·D-3은 processing/failed 픽스처 논문을 클릭하면 바로 도달하므로 오버라이드 불필요.
 * Phase D에서 실제 async 조건과 연결하며 이 블록은 제거한다.
 */
type StateOverride = "empty" | "loading" | "search-empty" | null;
function readStateOverride(): StateOverride {
  if (typeof window === "undefined") return null;
  const s = new URLSearchParams(window.location.search).get("state");
  return s === "empty" || s === "loading" || s === "search-empty" ? s : null;
}

export default function App() {
  const override = readStateOverride();

  const projects = override === "empty" ? [] : getProjects();
  const papers = override === "empty" ? [] : getPapers();
  const health = getHealth();
  const searchData =
    override === "search-empty"
      ? { query: "존재하지 않는 쿼리", total: 0, results: [] }
      : search("");
  const listLoading = override === "loading";

  const [view, setView] = useState<View>(
    override === "search-empty" ? "search" : "library",
  );
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(
    () => papers[0]?.id ?? null,
  );
  const [projectId, setProjectId] = useState<string | null>(
    () => projects[0]?.id ?? null,
  );
  const [modalOpen, setModalOpen] = useState(false);

  const selectedPaper = selectedPaperId ? getPaper(selectedPaperId) : null;
  const projectDetail = projectId ? getProjectDetail(projectId) : null;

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
        {view === "library" && (
          <LibraryScreen
            papers={papers}
            selectedId={selectedPaperId}
            onSelect={setSelectedPaperId}
            selectedPaper={override === "empty" ? null : selectedPaper}
            onAdd={() => setModalOpen(true)}
            loading={listLoading}
          />
        )}
        {view === "search" && (
          <SearchScreen data={searchData} loading={listLoading} />
        )}
        {view === "project" &&
          (projectDetail ? (
            <ProjectScreen detail={projectDetail} />
          ) : (
            <EmptyState
              title="프로젝트를 선택하세요"
              description="왼쪽 PROJECTS 목록에서 프로젝트를 고르세요."
            />
          ))}
      </main>

      {modalOpen && <AddPaperModal onClose={() => setModalOpen(false)} />}
    </div>
  );
}
