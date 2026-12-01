import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Project, Settings } from "../types/domain";
import { api } from "../utils/api";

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
  settings,
  selectedProjectId,
  previewMode,
  onSelect
}: {
  projects: Project[];
  settings: Settings;
  selectedProjectId: string | null;
  previewMode: "cards" | "list";
  onSelect: (projectId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverProjectId, setDragOverProjectId] = useState<string | null>(null);
  const updatePhase = useMutation({
    mutationFn: ({ project, phase }: { project: Project; phase: string }) =>
      api.updateProject(project.id, { phase, expectedVersion: project.metadataVersion || 1, allowArchivedEdit: project.archived }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const reorderProjects = useMutation({
    mutationFn: (projectIds: string[]) => api.reorderProjects(projectIds),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });

  function saveDragOrder(targetProjectId: string) {
    if (!draggedProjectId || draggedProjectId === targetProjectId) return;
    const fromIndex = projects.findIndex((project) => project.id === draggedProjectId);
    const toIndex = projects.findIndex((project) => project.id === targetProjectId);
    if (fromIndex < 0 || toIndex < 0) return;
    const nextProjects = [...projects];
    const [movedProject] = nextProjects.splice(fromIndex, 1);
    nextProjects.splice(toIndex, 0, movedProject);
    reorderProjects.mutate(nextProjects.map((project) => project.id));
  }

  function clearDragState() {
    setDraggedProjectId(null);
    setDragOverProjectId(null);
  }

  if (!projects.length) {
    return <div className="sidebar-empty">暂无项目</div>;
  }

  return (
    <div className={`project-list ${previewMode === "list" ? "compact" : ""}`}>
      {projects.map((project) => {
        const summary = summarize(project);
        return (
          <article
            key={project.id}
            className={`project-card ${selectedProjectId === project.id ? "selected" : ""} ${draggedProjectId === project.id ? "dragging" : ""} ${dragOverProjectId === project.id && draggedProjectId !== project.id ? "drag-over" : ""}`}
            draggable
            onClick={() => onSelect(project.id)}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", project.id);
              setDraggedProjectId(project.id);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDragOverProjectId(project.id);
            }}
            onDragLeave={() => setDragOverProjectId((current) => current === project.id ? null : current)}
            onDrop={(event) => {
              event.preventDefault();
              saveDragOrder(project.id);
              clearDragState();
            }}
            onDragEnd={clearDragState}
          >
            <div className="project-card-main">
              <strong>{project.name}</strong>
              <label className={`phase-control ${phaseClass(project.phase)}`} onClick={(event) => event.stopPropagation()}>
                <select
                  value={project.phase}
                  disabled={updatePhase.isPending}
                  title="快速编辑项目阶段"
                  onChange={(event) => updatePhase.mutate({ project, phase: event.target.value })}
                >
                  {settings.projectPhases.map((phase) => <option key={phase} className={phaseClass(phase)}>{phase}</option>)}
                </select>
              </label>
              {project.archived && <span className="archive-chip">已归档</span>}
              {previewMode === "list" && <span className="compact-total">{summary.total} 台</span>}
            </div>
            {previewMode === "cards" && (
              <>
                <span>共 {summary.total} 台一体机</span>
                {summary.groups && <small>{summary.groups}</small>}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}

function phaseClass(phase: string) {
  if (phase.includes("设计")) return "phase-design";
  if (phase.includes("深化")) return "phase-develop";
  if (phase.includes("制作")) return "phase-production";
  if (phase.includes("交付")) return "phase-delivery";
  return "phase-other";
}
