import { create } from "zustand";

type View = "project" | "stats" | "settings";

interface UiState {
  selectedProjectId: string | null;
  view: View;
  toast: string | null;
  setSelectedProjectId: (projectId: string | null) => void;
  setView: (view: View) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  selectedProjectId: null,
  view: "project",
  toast: null,
  setSelectedProjectId: (projectId) => set({ selectedProjectId: projectId, view: "project" }),
  setView: (view) => set({ view }),
  showToast: (message) => set({ toast: message }),
  clearToast: () => set({ toast: null })
}));
