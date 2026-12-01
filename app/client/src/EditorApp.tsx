import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ErrorState, Skeleton } from "./components/Feedback";
import { ProjectSidebar } from "./components/ProjectSidebar";
import { ProjectView } from "./components/ProjectView";
import { SettingsView } from "./components/SettingsView";
import { StatsView } from "./components/StatsView";
import { useAppState } from "./hooks/useAppState";
import { useUiStore } from "./store/uiStore";
import { api } from "./utils/api";

export function EditorApp() {
  const queryClient = useQueryClient();
  const { data, error, isLoading, refetch } = useAppState();
  const selectedProjectId = useUiStore((state) => state.selectedProjectId);
  const setSelectedProjectId = useUiStore((state) => state.setSelectedProjectId);
  const view = useUiStore((state) => state.view);
  const setView = useUiStore((state) => state.setView);
  const toast = useUiStore((state) => state.toast);
  const clearToast = useUiStore((state) => state.clearToast);
  const [sidebarPreviewMode, setSidebarPreviewMode] = useState<"cards" | "list">("cards");
  const createProject = useMutation({
    mutationFn: () => api.createProject({ name: "新建博物馆项目", phase: "设计阶段", note: "" }),
    onSuccess: (project) => {
      setSelectedProjectId(project.id);
      queryClient.invalidateQueries({ queryKey: ["app-state"] });
    }
  });

  const projects = data?.database.projects.filter((project) => !project.deleted) || [];
  const selectedProject = projects.find((project) => project.id === selectedProjectId) || projects[0] || null;

  useEffect(() => {
    if (!selectedProjectId && selectedProject) {
      setSelectedProjectId(selectedProject.id);
    }
  }, [selectedProject, selectedProjectId, setSelectedProjectId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(clearToast, 2400);
    return () => window.clearTimeout(timer);
  }, [clearToast, toast]);

  if (error && !data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  if (isLoading && !data) {
    return <Skeleton />;
  }

  if (!data) return null;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span>工作台</span>
          <strong>文博项目维护</strong>
        </div>
        <button className="primary-button full" disabled={createProject.isPending} onClick={() => createProject.mutate()}>
          {createProject.isPending ? "创建中..." : "新建项目"}
        </button>
        <div className="sidebar-view-toggle" aria-label="项目栏预览方式">
          <button className={sidebarPreviewMode === "cards" ? "active" : ""} onClick={() => setSidebarPreviewMode("cards")}>卡片</button>
          <button className={sidebarPreviewMode === "list" ? "active" : ""} onClick={() => setSidebarPreviewMode("list")}>列表</button>
        </div>
        {createProject.error && <div className="inline-error">{createProject.error.message}</div>}
        <ProjectSidebar
          projects={projects}
          settings={data.settings}
          selectedProjectId={selectedProject?.id || null}
          previewMode={sidebarPreviewMode}
          onSelect={setSelectedProjectId}
        />
      </aside>

      <main className="main-area">
        {error && <div className="server-offline" role="alert">服务器暂时离线或不可达。请确认主机已开机、服务及 Tailscale 已连接；本机未提交的输入会保留，恢复后自动重试。<button onClick={() => refetch()}>重新连接</button></div>}
        <nav className="topbar">
          <a className="secondary-button" href="/">项目展示与汇报</a>
          <button className={view === "project" ? "active" : ""} onClick={() => setView("project")}>项目档案</button>
          <button className={view === "stats" ? "active" : ""} onClick={() => setView("stats")}>统计信息</button>
          <button className={view === "settings" ? "active" : ""} onClick={() => setView("settings")}>设置</button>
        </nav>

        {view === "stats" && <StatsView stats={data.stats} />}
        {view === "settings" && <SettingsView settings={data.settings} sizeItems={data.sizeLibrary.items} sizeVersion={data.sizeLibrary.version} />}
        {view === "project" && selectedProject && (
          <ProjectView key={selectedProject.id} project={selectedProject} settings={data.settings} sizeItems={data.sizeLibrary.items} />
        )}
        {view === "project" && !selectedProject && (
          <div className="view-shell">
            <div className="empty-state">
              <h3>还没有项目</h3>
              <p>点击左侧“新建项目”，开始建立你的第一份一体机统计档案。</p>
            </div>
          </div>
        )}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
