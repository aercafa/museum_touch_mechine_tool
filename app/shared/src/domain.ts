export type ProjectPhase = "设计阶段" | "深化阶段" | "制作阶段" | "交付" | string;

export type ScreenCategory = "regular" | "bar" | "round" | "custom";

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
  metadataVersion?: number;
  createdAt: string;
  updatedAt: string;
  items: DeviceItem[];
}

export interface Database {
  version: number;
  projects: Project[];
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

export interface SizeLibrary {
  version: number;
  items: SizeLibraryItem[];
  importedAt: string | null;
  sourceFileName: string | null;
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

export interface QuantityDatum {
  name: string;
  quantity: number;
}

export interface InchStatDatum extends QuantityDatum {
  inch: string;
  category: ScreenCategory;
  details: string;
  screenTypes: Array<{
    name: string;
    quantity: number;
  }>;
}

export interface ScreenCategorySummary {
  category: ScreenCategory;
  name: string;
  quantity: number;
}

export interface ScreenShareDatum extends QuantityDatum {
  category: ScreenCategory;
}

export interface DashboardStats {
  projectCount: number;
  archivedProjectCount: number;
  totalDeviceQuantity: number;
  deviceModeCount: number;
  quantityByInch: InchStatDatum[];
  quantityByInchByCategory: Record<ScreenCategory, InchStatDatum[]>;
  screenCategories: ScreenCategorySummary[];
  screenShare: ScreenShareDatum[];
  quantityByDeviceMode: QuantityDatum[];
}

export interface AppStatePayload {
  database: Database;
  sizeLibrary: SizeLibrary;
  settings: Settings;
  stats: DashboardStats;
}

export interface PresentationPayload {
  projects: Project[];
  stats: DashboardStats;
  source: { id: string; label: string; publicUrl?: string };
  revision: string;
  syncedAt: string;
  mode: "host" | "viewer";
  canEdit: boolean;
  connectedHost?: string;
}
