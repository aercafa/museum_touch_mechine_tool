import type { AppStatePayload, DeviceItem, Project, Settings } from "../types/domain";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    ...init
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({ message: "请求失败" }));
    throw new Error(payload.message || "请求失败");
  }
  return response.json() as Promise<T>;
}

export const api = {
  state: () => request<AppStatePayload>("/api/state"),
  createProject: (payload: Partial<Project>) =>
    request<Project>("/api/projects", { method: "POST", body: JSON.stringify(payload) }),
  reorderProjects: (projectIds: string[]) =>
    request<{ ok: boolean; projectIds: string[] }>("/api/projects/reorder", { method: "POST", body: JSON.stringify({ projectIds }) }),
  updateProject: (projectId: string, payload: Partial<Project> & { allowArchivedEdit?: boolean }) =>
    request<Project>(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  archiveProject: (projectId: string) =>
    request<Project>(`/api/projects/${projectId}/archive`, { method: "POST", body: JSON.stringify({}) }),
  restoreProject: (projectId: string) =>
    request<Project>(`/api/projects/${projectId}/restore`, { method: "POST", body: JSON.stringify({}) }),
  createItem: (projectId: string, payload: Partial<DeviceItem> & { allowArchivedEdit?: boolean }) =>
    request<DeviceItem>(`/api/projects/${projectId}/items`, { method: "POST", body: JSON.stringify(payload) }),
  updateItem: (projectId: string, itemId: string, payload: Partial<DeviceItem> & { allowArchivedEdit?: boolean }) =>
    request<DeviceItem>(`/api/projects/${projectId}/items/${itemId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  duplicateItem: (projectId: string, itemId: string) =>
    request<DeviceItem>(`/api/projects/${projectId}/items/${itemId}/duplicate`, { method: "POST", body: JSON.stringify({}) }),
  deleteItem: (projectId: string, itemId: string) =>
    request<DeviceItem>(`/api/projects/${projectId}/items/${itemId}/delete`, { method: "POST", body: JSON.stringify({}) }),
  updateSettings: (payload: Partial<Settings>) =>
    request<Settings>("/api/settings", { method: "PATCH", body: JSON.stringify(payload) }),
  updateSizeLibraryItems: (items: Array<{
    id?: string;
    inch: string;
    screenType: string;
    outerWidth: number;
    outerHeight: number;
    displayWidth: number;
    displayHeight: number;
  }>) =>
    request<{ saved: number }>("/api/size-library/items", { method: "PATCH", body: JSON.stringify({ items }) }),
  testAi: () => request<{ ok: boolean; message: string }>("/api/ai/test", { method: "POST", body: JSON.stringify({}) }),
  importSizeLibrary: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{
      imported: number;
      mode: string;
      rowsScanned: number;
      diagnostics: string[];
      preview: Array<{
        inch: string;
        screenType: string;
        outerWidth: number;
        outerHeight: number;
        displayWidth: number;
        displayHeight: number;
      }>;
    }>("/api/size-library/import", { method: "POST", body: form });
  },
  importFullPackage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{
      ok: boolean;
      importedProjects: number;
      importedItems: number;
      importedSizeItems: number;
      importedAttachments: number;
    }>("/api/import/full-package", { method: "POST", body: form });
  },
  uploadAttachment: (projectId: string, itemId: string, kind: "render" | "orthographic", file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/api/uploads/${projectId}/${itemId}/${kind}`, { method: "POST", body: form });
  },
  deleteAttachment: (projectId: string, itemId: string, attachmentId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/items/${itemId}/attachments/${attachmentId}/delete`, { method: "POST", body: JSON.stringify({}) }),
  revealAttachment: (projectId: string, itemId: string, attachmentId: string) =>
    request<{ ok: boolean; path: string }>(`/api/projects/${projectId}/items/${itemId}/attachments/${attachmentId}/reveal`, { method: "POST", body: JSON.stringify({}) })
};

export const exportUrl = (path: string) => path;
