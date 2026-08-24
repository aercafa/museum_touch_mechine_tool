export type ProjectPhase = "设计阶段" | "深化阶段" | "制作阶段" | "交付" | string;

export interface AttachmentFile {
  id: string;
  fileName: string;
  storedName: string;
  url: string;
  size: number;
  uploadedAt: string;
}

export interface DeviceDimensions {
  outerWidth: number;
  outerHeight: number;
  displayWidth: number;
  displayHeight: number;
  customized: boolean;
}

export interface DeviceItem {
  id: string;
  inch: string;
  screenType: string;
  quantity: number;
  deviceMode: string;
  interactionPurpose: string;
  installation: string;
  supplier: string;
  model: string;
  dimensions: DeviceDimensions;
  materialAndPalette: string;
  attachments: {
    renders: AttachmentFile[];
    orthographic: AttachmentFile | null;
  };
  extraNote: string;
  deleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  phase: ProjectPhase;
  note: string;
  archived: boolean;
  deleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  items: DeviceItem[];
}

export interface SizeLibraryItem {
  id: string;
  inch: string;
  screenType: string;
  outerWidth: number;
  outerHeight: number;
  displayWidth: number;
  displayHeight: number;
}

export interface Settings {
  version: number;
  dataDirectory: string;
  attachmentDirectory: string;
  projectPhases: string[];
  screenTypes: string[];
  deviceModes: string[];
  installations: string[];
  autoSave: {
    enabled: boolean;
    intervalSeconds: number;
  };
  backup: {
    enabled: boolean;
    keepLatest: number;
  };
  deleteProtection: {
    softDelete: boolean;
    requireConfirm: boolean;
  };
  aiRecognition: {
    enabled: boolean;
    apiUrl: string;
    apiKey: string;
    model: string;
  };
}

export interface AppStatePayload {
  database: {
    version: number;
    projects: Project[];
  };
  sizeLibrary: {
    version: number;
    items: SizeLibraryItem[];
    importedAt: string | null;
    sourceFileName: string | null;
  };
  settings: Settings;
  stats: DashboardStats;
}

export interface DashboardStats {
  projectCount: number;
  archivedProjectCount: number;
  totalDeviceQuantity: number;
  deviceModeCount: number;
  quantityByInch: Array<{ name: string; quantity: number }>;
  quantityByDeviceMode: Array<{ name: string; quantity: number }>;
}
