import type { Project } from "../types/domain";

function summarize(project: Project) {
  const activeItems = project.items.filter((item) => !item.deleted);
  const total = activeItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const groups = new Map<string, number>();
  for (const item of activeItems) {
    const key = `${item.inch || "未填寸数"} / ${item.screenType || "未填类型"}`;
    groups.set(key, (groups.get(key) || 0) + Number(item.quantity || 0));
  }
  return {
    total,
    groups: Array.from(groups, ([name, count]) => `${name} x ${count}`).join(" · ")
  };
}

export function ProjectSidebar({
  projects,
  selectedProjectId,
  onSelect
}: {
  projects: Project[];
  selectedProjectId: string | null;
  onSelect: (projectId: string) => void;
}) {
  if (!projects.length) {
    return <div className="sidebar-empty">暂无项目</div>;
  }

  return (
    <div className="project-list">
      {projects.map((project) => {
        const summary = summarize(project);
        return (
          <button
            key={project.id}
            className={`project-card ${selectedProjectId === project.id ? "selected" : ""}`}
            onClick={() => onSelect(project.id)}
          >
            <strong>{project.name}</strong>
            <span className="phase">{project.phase}{project.archived ? " · 已归档" : ""}</span>
            <span>共 {summary.total} 台一体机</span>
            {summary.groups && <small>{summary.groups}</small>}
          </button>
        );
      })}
    </div>
  );
}
