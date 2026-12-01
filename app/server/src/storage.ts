import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { notifyChange } from "./changes.js";
import type { Database, Project, Settings, SizeLibrary } from "./types.js";

export const ROOT_DIR = path.resolve(process.env.WORKBENCH_DATA_ROOT || process.cwd());
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const EXPORTS_DIR = path.join(DATA_DIR, "exports");
export const ATTACHMENTS_DIR = path.join(ROOT_DIR, "attachments");
export const BACKUPS_DIR = path.join(ROOT_DIR, "backups");
export const DATABASE_PATH = path.join(DATA_DIR, "database.json");
export const SETTINGS_PATH = path.join(DATA_DIR, "settings.json");
export const SIZE_LIBRARY_PATH = path.join(DATA_DIR, "size-library.json");
export const INSTANCE_PATH = path.join(DATA_DIR, "instance.json");

const now = () => new Date().toISOString();

async function atomicJson(filePath: string, value: unknown) {
  const temporary = `${filePath}.${nanoid()}.tmp`;
  try {
    const file = await fs.open(temporary, "wx");
    try {
      await file.writeFile(JSON.stringify(value, null, 2), "utf-8");
      await file.sync();
    } finally {
      await file.close();
    }
    await fs.rename(temporary, filePath);
    notifyChange();
  } finally {
    await fs.unlink(temporary).catch(() => undefined);
  }
}

export function defaultDatabase(): Database {
  return {
    version: 1,
    projects: []
  };
}

export function defaultSizeLibrary(): SizeLibrary {
  return {
    version: 1,
    items: [],
    importedAt: null,
    sourceFileName: null
  };
}

export function defaultSettings(): Settings {
  return {
    version: 1,
    dataDirectory: DATA_DIR,
    attachmentDirectory: ATTACHMENTS_DIR,
    projectPhases: ["设计阶段", "深化阶段", "制作阶段", "交付"],
    screenTypes: ["常规屏", "条形屏"],
    deviceModes: ["触摸一体机", "显示一体机", "其他"],
    installations: ["壁挂", "嵌入", "单独立式", "桌面式"],
    autoSave: {
      enabled: true,
      intervalSeconds: 5
    },
    backup: {
      enabled: true,
      keepLatest: 20
    },
    deleteProtection: {
      softDelete: true,
      requireConfirm: true
    },
    aiRecognition: {
      enabled: false,
      apiUrl: "https://api.deepseek.com/chat/completions",
      apiKey: "",
      model: "deepseek-chat"
    }
  };
}

export async function ensureRuntimeFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(EXPORTS_DIR, { recursive: true });
  await fs.mkdir(ATTACHMENTS_DIR, { recursive: true });
  await fs.mkdir(path.join(DATA_DIR, "_tmp"), { recursive: true });
  await fs.mkdir(path.join(ATTACHMENTS_DIR, "_tmp"), { recursive: true });
  await fs.mkdir(BACKUPS_DIR, { recursive: true });
  await ensureJson(DATABASE_PATH, defaultDatabase());
  await ensureJson(SETTINGS_PATH, defaultSettings());
  await ensureJson(SIZE_LIBRARY_PATH, defaultSizeLibrary());
  await ensureJson(INSTANCE_PATH, { id: nanoid() });
}

async function ensureJson(filePath: string, value: unknown) {
  try {
    await fs.access(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    await atomicJson(filePath, value);
  }
}

export async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

export async function readDatabase() {
  return readJson<Database>(DATABASE_PATH, defaultDatabase());
}

export async function readSettings() {
  const defaults = defaultSettings();
  const saved = await readJson<Settings>(SETTINGS_PATH, defaults);
  const deviceModes = Array.from(new Set([...saved.deviceModes, ...defaults.deviceModes]))
    .filter((mode) => !["纯播放显示一体机"].includes(mode));
  return {
    ...defaults,
    ...saved,
    autoSave: { ...defaults.autoSave, ...saved.autoSave },
    backup: { ...defaults.backup, ...saved.backup },
    deleteProtection: { ...defaults.deleteProtection, ...saved.deleteProtection },
    aiRecognition: { ...defaults.aiRecognition, ...saved.aiRecognition },
    deviceModes
  };
}

export async function readSizeLibrary() {
  return readJson<SizeLibrary>(SIZE_LIBRARY_PATH, defaultSizeLibrary());
}

export async function writeSettings(settings: Settings) {
  await atomicJson(SETTINGS_PATH, settings);
}

export async function writeSizeLibrary(sizeLibrary: SizeLibrary) {
  await atomicJson(SIZE_LIBRARY_PATH, sizeLibrary);
}

export async function writeDatabase(database: Database, shouldBackup = true) {
  if (shouldBackup) {
    await backupDatabase();
  }
  await atomicJson(DATABASE_PATH, database);
  await pruneBackups();
}

export async function backupDatabase() {
  try {
    await fs.access(DATABASE_PATH);
    const stamp = `${new Date().toISOString().replace(/[-:.]/g, "").replace("T", "-").replace("Z", "")}-${nanoid(6)}`;
    await fs.copyFile(DATABASE_PATH, path.join(BACKUPS_DIR, `database-${stamp}.json`));
  } catch {
    // First save has no previous database; nothing to back up.
  }
}

async function pruneBackups() {
  const settings = await readSettings();
  const keepLatest = Math.max(1, Number(settings.backup.keepLatest || 20));
  const files = (await fs.readdir(BACKUPS_DIR))
    .filter((name) => name.startsWith("database-") && name.endsWith(".json"))
    .sort()
    .reverse();

  await Promise.all(
    files.slice(keepLatest).map((name) => fs.unlink(path.join(BACKUPS_DIR, name)).catch(() => undefined))
  );
}

export function createProject(input: Partial<Project>): Project {
  const date = now();
  return {
    id: nanoid(),
    name: String(input.name || "未命名项目").trim(),
    phase: String(input.phase || "设计阶段"),
    note: String(input.note || ""),
    archived: false,
    deleted: false,
    version: 1,
    createdAt: date,
    updatedAt: date,
    items: []
  };
}

export function touchProject(project: Project) {
  project.version += 1;
  project.updatedAt = now();
}

export function notDeletedProjects(database: Database) {
  return database.projects.filter((project) => !project.deleted);
}
