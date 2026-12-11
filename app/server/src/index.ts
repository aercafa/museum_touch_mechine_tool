import express from "express";
import AdmZip from "adm-zip";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import multer from "multer";
import readXlsxFile from "read-excel-file/node";
import { nanoid } from "nanoid";
import { allProjectsCsv, projectRows, statsCsv } from "./csv.js";
import { calculateStats } from "./stats.js";
import { assertVersion, exclusive } from "./concurrency.js";
import { changeStream, closeChangeStreams, revision } from "./changes.js";
import { viewerGateway } from "./viewerGateway.js";
import { moveUploadedFile } from "./uploadFiles.js";
import {
  ATTACHMENTS_DIR,
  BACKUPS_DIR,
  DATABASE_PATH,
  DATA_DIR,
  ROOT_DIR,
  INSTANCE_PATH,
  SETTINGS_PATH,
  SIZE_LIBRARY_PATH,
  createProject,
  defaultDatabase,
  defaultSettings,
  defaultSizeLibrary,
  ensureRuntimeFiles,
  readDatabase,
  readJson,
  readSettings,
  readSizeLibrary,
  touchProject,
  writeDatabase,
  writeSettings,
  writeSizeLibrary
} from "./storage.js";
import type { AttachmentFile, Database, DeviceItem, Project, Settings, SizeLibrary, SizeLibraryItem } from "./types.js";

const app = express();
const upload = multer({ dest: path.join(os.tmpdir(), "museum-workbench-uploads"), limits: { fileSize: 50 * 1024 * 1024 } });
const port = Number(process.env.PORT || 3100);
const now = () => new Date().toISOString();
const clientDist = path.join(process.cwd(), "dist", "client");
const transferUpload = multer({ dest: path.join(os.tmpdir(), "museum-workbench-packages"), limits: { fileSize: 512 * 1024 * 1024 } });
const host = process.env.HOST || "127.0.0.1";

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    let accepted = !origin;
    try {
      accepted = accepted || Boolean(origin && (new URL(origin).host === req.get("host") || (process.env.WORKBENCH_ALLOWED_ORIGINS || "").split(",").map((value) => value.trim()).includes(origin)));
    } catch { /* Malformed origins are rejected. */ }
    if (!accepted) {
      res.status(403).json({ message: "不接受来自其他网站的写入请求。" });
      return;
    }
  }
  next();
});
app.get("/api/health", (_req, res) => { res.json({ ok: true }); });
app.get("/api/presentation/events", changeStream);
app.get("/api/presentation/state", asyncRoute(async (_req, res) => {
  const database = await readDatabase();
  const instance = await readJson(INSTANCE_PATH, { id: "unknown" });
  res.json({
    projects: database.projects.filter((project) => !project.deleted).map((project) => ({ ...project, items: project.items.filter((item) => !item.deleted) })),
    stats: calculateStats(database),
    source: { id: instance.id, label: process.env.WORKBENCH_HOST_NAME || "文博项目主机", publicUrl: process.env.WORKBENCH_PUBLIC_URL || undefined },
    revision: revision(), syncedAt: now(), mode: "host", canEdit: true
  });
}));
app.use(express.json({ limit: "10mb" }));
app.use("/attachments", express.static(ATTACHMENTS_DIR));

function asyncRoute(handler: express.RequestHandler): express.RequestHandler {
  return (req, res, next) => { void exclusive(async () => handler(req, res, next)).catch(next); };
}

function sendCsv(res: express.Response, fileName: string, content: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(fileName)}"`);
  res.send(content);
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

async function exists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function createFullPackageZip() {
  const zip = new AdmZip();
  zip.addFile("manifest.json", Buffer.from(JSON.stringify({
    app: "museum-all-in-one-workbench",
    packageVersion: 1,
    exportedAt: now()
  }, null, 2), "utf-8"));

  if (await exists(DATABASE_PATH)) zip.addLocalFile(DATABASE_PATH, "data");
  if (await exists(SETTINGS_PATH)) zip.addLocalFile(SETTINGS_PATH, "data");
  if (await exists(SIZE_LIBRARY_PATH)) zip.addLocalFile(SIZE_LIBRARY_PATH, "data");
  if (await exists(ATTACHMENTS_DIR)) zip.addLocalFolder(ATTACHMENTS_DIR, "attachments");

  return zip;
}

function safeZipEntryPath(rootDir: string, entryName: string) {
  const normalizedName = entryName.replace(/\\/g, "/");
  if (
    normalizedName.startsWith("/") ||
    normalizedName.includes("../") ||
    /^[a-zA-Z]:\//.test(normalizedName)
  ) {
    throw Object.assign(new Error("数据包中包含不安全路径，已拒绝导入。"), { status: 400 });
  }
  const targetPath = path.resolve(rootDir, normalizedName);
  const root = path.resolve(rootDir);
  if (targetPath !== root && !targetPath.startsWith(`${root}${path.sep}`)) {
    throw Object.assign(new Error("数据包解压路径越界，已拒绝导入。"), { status: 400 });
  }
  return targetPath;
}

function parsePackageJson<T>(zip: AdmZip, entryName: string, fallback: T) {
  const entry = zip.getEntry(entryName);
  if (!entry) return fallback;
  return JSON.parse(entry.getData().toString("utf-8")) as T;
}

function validateTransferPackage(zip: AdmZip) {
  const entries = zip.getEntries();
  const names = new Set(entries.map((entry) => entry.entryName.replace(/\\/g, "/")));
  if (!names.has("data/database.json")) {
    throw Object.assign(new Error("数据包缺少 data/database.json，无法导入。"), { status: 400 });
  }

  for (const entry of entries) {
    safeZipEntryPath(ROOT_DIR, entry.entryName);
  }

  const database = parsePackageJson<Database>(zip, "data/database.json", defaultDatabase());
  const settings = parsePackageJson<Settings>(zip, "data/settings.json", defaultSettings());
  const sizeLibrary = parsePackageJson<SizeLibrary>(zip, "data/size-library.json", defaultSizeLibrary());
  if (!Array.isArray(database.projects)) {
    throw Object.assign(new Error("database.json 格式不正确：缺少 projects 数组。"), { status: 400 });
  }
  if (!Array.isArray(sizeLibrary.items)) {
    throw Object.assign(new Error("size-library.json 格式不正确：缺少 items 数组。"), { status: 400 });
  }
  return { database, settings, sizeLibrary };
}

function localizeSettings(settings: Settings): Settings {
  return {
    ...defaultSettings(),
    ...settings,
    dataDirectory: DATA_DIR,
    attachmentDirectory: ATTACHMENTS_DIR,
    autoSave: { ...defaultSettings().autoSave, ...settings.autoSave },
    backup: { ...defaultSettings().backup, ...settings.backup },
    deleteProtection: { ...defaultSettings().deleteProtection, ...settings.deleteProtection },
    aiRecognition: { ...defaultSettings().aiRecognition, ...settings.aiRecognition }
  };
}

async function writeZipEntries(zip: AdmZip, rootDir: string) {
  for (const entry of zip.getEntries()) {
    const normalizedName = entry.entryName.replace(/\\/g, "/");
    if (entry.isDirectory || normalizedName === "manifest.json") continue;
    if (!normalizedName.startsWith("data/") && !normalizedName.startsWith("attachments/")) continue;
    const targetPath = safeZipEntryPath(rootDir, normalizedName);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, entry.getData());
  }
}

function findProject(projects: Project[], id: string) {
  const project = projects.find((candidate) => candidate.id === id);
  if (!project) {
    throw Object.assign(new Error("项目不存在"), { status: 404 });
  }
  return project;
}

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : String(value || "");
}

function attachmentPath(file: AttachmentFile) {
  const relativeUrl = decodeURIComponent(file.url.replace(/^\/attachments\//, ""));
  const absolutePath = path.resolve(ATTACHMENTS_DIR, relativeUrl);
  const root = path.resolve(ATTACHMENTS_DIR);
  if (absolutePath !== root && !absolutePath.startsWith(`${root}${path.sep}`)) {
    throw new Error("附件路径不在归档目录内");
  }
  return absolutePath;
}

function findAttachment(item: DeviceItem, attachmentId: string) {
  const renderIndex = item.attachments.renders.findIndex((file) => file.id === attachmentId);
  if (renderIndex >= 0) {
    return { file: item.attachments.renders[renderIndex], kind: "render" as const, renderIndex };
  }
  if (item.attachments.orthographic?.id === attachmentId) {
    return { file: item.attachments.orthographic, kind: "orthographic" as const, renderIndex: -1 };
  }
  return null;
}

function revealInFileManager(absolutePath: string) {
  if (os.platform() === "win32") {
    spawn("explorer.exe", [`/select,${absolutePath}`], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  if (os.platform() === "darwin") {
    spawn("open", ["-R", absolutePath], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  spawn("xdg-open", [path.dirname(absolutePath)], { detached: true, stdio: "ignore" }).unref();
}

function safeSegment(value: string, fallback: string) {
  const safe = value
    .normalize("NFKD")
    .replace(/寸/g, "in")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return safe || fallback;
}

function shortId(id: string) {
  return safeSegment(id, "id").slice(0, 8);
}

function screenTypeSegment(screenType: string) {
  if (screenType.includes("常规")) return "standard";
  if (screenType.includes("条")) return "bar";
  return safeSegment(screenType, "custom");
}

function attachmentRelativeDir(project: Project, item: DeviceItem, type: "render" | "orthographic") {
  const projectDir = `project_${shortId(project.id)}`;
  const inch = safeSegment(item.inch, "unknown").replace(/in$/i, "in");
  const itemDir = `item_${inch}_${screenTypeSegment(item.screenType)}_${shortId(item.id)}`;
  return path.join(projectDir, itemDir, type === "render" ? "render" : "ortho");
}

function createItem(input: Partial<DeviceItem>): DeviceItem {
  const date = now();
  return {
    id: input.id || nanoid(),
    inch: String(input.inch || ""),
    screenType: String(input.screenType || ""),
    quantity: Math.max(1, Number(input.quantity || 1)),
    deviceMode: String(input.deviceMode || ""),
    interactionPurpose: String(input.interactionPurpose || ""),
    installation: String(input.installation || ""),
    supplier: String(input.supplier || ""),
    model: String(input.model || ""),
    dimensions: {
      outerWidth: Number(input.dimensions?.outerWidth || 0),
      outerHeight: Number(input.dimensions?.outerHeight || 0),
      displayWidth: Number(input.dimensions?.displayWidth || 0),
      displayHeight: Number(input.dimensions?.displayHeight || 0),
      customized: Boolean(input.dimensions?.customized)
    },
    materialAndPalette: String(input.materialAndPalette || ""),
    attachments: {
      renders: input.attachments?.renders || [],
      orthographic: input.attachments?.orthographic || null
    },
    extraNote: String(input.extraNote || ""),
    deleted: false,
    version: 1,
    createdAt: date,
    updatedAt: date
  };
}

function patchItem(target: DeviceItem, input: Partial<DeviceItem>) {
  Object.assign(target, {
    inch: input.inch ?? target.inch,
    screenType: input.screenType ?? target.screenType,
    quantity: input.quantity == null ? target.quantity : Math.max(1, Number(input.quantity)),
    deviceMode: input.deviceMode ?? target.deviceMode,
    interactionPurpose: input.interactionPurpose ?? target.interactionPurpose,
    installation: input.installation ?? target.installation,
    supplier: input.supplier ?? target.supplier,
    model: input.model ?? target.model,
    materialAndPalette: input.materialAndPalette ?? target.materialAndPalette,
    extraNote: input.extraNote ?? target.extraNote
  });

  if (input.dimensions) {
    target.dimensions = {
      ...target.dimensions,
      ...input.dimensions,
      outerWidth: Number(input.dimensions.outerWidth ?? target.dimensions.outerWidth),
      outerHeight: Number(input.dimensions.outerHeight ?? target.dimensions.outerHeight),
      displayWidth: Number(input.dimensions.displayWidth ?? target.dimensions.displayWidth),
      displayHeight: Number(input.dimensions.displayHeight ?? target.dimensions.displayHeight)
    };
  }

  target.version += 1;
  target.updatedAt = now();
}

function cellText(value: unknown) {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const objectValue = value as { text?: unknown; result?: unknown; richText?: Array<{ text: string }>; hyperlink?: unknown };
    if (objectValue.text) return String(objectValue.text);
    if (objectValue.result != null) return String(objectValue.result);
    if (Array.isArray(objectValue.richText)) return objectValue.richText.map((part) => part.text).join("");
    if (objectValue.hyperlink) return String(objectValue.hyperlink);
  }
  return String(value);
}

function normalizeHeader(value: string) {
  return value.replace(/\s/g, "").replace(/[()（）:：/\\_-]/g, "").toLowerCase();
}

function findHeaderIndex(headers: Map<string, number>, aliases: string[]) {
  const normalizedAliases = aliases.map(normalizeHeader);
  for (const [header, index] of headers) {
    const normalizedHeader = normalizeHeader(header);
    if (normalizedAliases.some((alias) => normalizedHeader.includes(alias) || alias.includes(normalizedHeader))) {
      return index;
    }
  }
  return undefined;
}

function hasHeader(headers: Map<string, number>, aliases: string[]) {
  return findHeaderIndex(headers, aliases) != null;
}

function firstNumber(value: string) {
  const match = value.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function secondNumber(value: string) {
  const matches = value.match(/-?\d+(?:\.\d+)?/g);
  return matches?.[1] ? Number(matches[1]) : 0;
}

function detectInch(row: unknown[]) {
  for (const cell of row) {
    const text = cellText(cell).trim();
    const match = text.match(/(\d+(?:\.\d+)?)\s*(?:寸|英寸|inch|")/i);
    if (match) return `${match[1]}寸`;
  }
  return "";
}

function detectScreenType(row: unknown[], productName = "") {
  const text = `${productName} ${row.map(cellText).join(" ")}`;
  if (/条形|长条|横屏|竖屏|bar/i.test(text)) return "条形屏";
  if (/常规|普通|标准/i.test(text)) return "常规屏";
  if (/触摸|电容触摸|一体机/i.test(text)) return "常规屏";
  return "常规屏";
}

function detectDimensionPairs(row: unknown[]) {
  const pairs: Array<{ width: number; height: number; source: string }> = [];
  for (const cell of row) {
    const text = cellText(cell);
    const pairMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:x|×|\*|X|乘|mm\s*[x×*])\s*(\d+(?:\.\d+)?)/);
    if (pairMatch) {
      pairs.push({ width: Number(pairMatch[1]), height: Number(pairMatch[2]), source: text });
      continue;
    }
    const numbers = text.match(/\d+(?:\.\d+)?/g);
    if (numbers && numbers.length >= 2 && /尺寸|区域|显示|外形|外观|整机|mm/i.test(text)) {
      pairs.push({ width: Number(numbers[0]), height: Number(numbers[1]), source: text });
    }
  }
  return pairs;
}

function inferSizeRows(rows: unknown[][]) {
  return rows.map((row) => {
    const pairs = detectDimensionPairs(row);
    const inch = detectInch(row);
    return {
      id: nanoid(),
      inch,
      screenType: detectScreenType(row),
      outerWidth: pairs[0]?.width || 0,
      outerHeight: pairs[0]?.height || 0,
      displayWidth: pairs[1]?.width || 0,
      displayHeight: pairs[1]?.height || 0
    };
  }).filter((item) => item.inch && (item.outerWidth || item.displayWidth));
}

function readTwoLineDeviceList(headers: Map<string, number>, secondHeaders: Map<string, number>, rows: unknown[][], headerRowIndex: number) {
  const productIndex = findHeaderIndex(headers, ["产品名称"]);
  const modelIndex = findHeaderIndex(secondHeaders, ["型号"]);
  const displayIndex = findHeaderIndex(headers, ["实际物理屏幕显示尺寸", "物理屏幕显示尺寸", "屏幕显示尺寸", "显示尺寸"]);
  const outerIndex = findHeaderIndex(headers, ["加边框总尺寸", "带边框总尺寸", "外框总尺寸", "外形尺寸"]);

  if (productIndex == null || displayIndex == null || outerIndex == null) {
    return [];
  }

  return rows.slice(headerRowIndex + 2).map((row) => {
    const productName = cellText(row[productIndex]).trim();
    const displayText = cellText(row[displayIndex]).trim();
    const outerText = cellText(row[outerIndex]).trim();
    const inch = detectInch([productName]);
    return {
      id: nanoid(),
      inch,
      screenType: detectScreenType(row, productName),
      outerWidth: firstNumber(outerText),
      outerHeight: secondNumber(outerText),
      displayWidth: firstNumber(displayText),
      displayHeight: secondNumber(displayText),
      model: modelIndex == null ? "" : cellText(row[modelIndex]).trim()
    };
  }).filter((item) => item.inch && (item.outerWidth || item.displayWidth));
}

async function readSizeRows(filePath: string, originalName: string) {
  const rows = originalName.toLowerCase().endsWith(".csv")
    ? parseCsv(await fs.readFile(filePath, "utf-8"))
    : await readXlsxFile(filePath);
  const diagnostics: string[] = [];
  if (!rows.length) return { items: [], diagnostics: ["文件为空或未读取到工作表。"], rowsScanned: 0, mode: "empty" };
  let headerRowIndex = 0;
  let headers = new Map<string, number>();
  let secondHeaders = new Map<string, number>();
  let foundHeader = false;
  let foundTwoLineDeviceList = false;

  for (let rowIndex = 0; rowIndex < Math.min(rows.length, 12); rowIndex += 1) {
    const candidateHeaders = new Map<string, number>();
    rows[rowIndex].forEach((cell, index) => {
      const text = cellText(cell).trim();
      if (text) candidateHeaders.set(text, index);
    });
    const candidateSecondHeaders = new Map<string, number>();
    rows[rowIndex + 1]?.forEach((cell, index) => {
      const text = cellText(cell).trim();
      if (text) candidateSecondHeaders.set(text, index);
    });
    const looksLikeTwoLineDeviceList =
      hasHeader(candidateHeaders, ["产品名称"]) &&
      hasHeader(candidateHeaders, ["实际物理屏幕显示尺寸", "物理屏幕显示尺寸", "屏幕显示尺寸"]) &&
      hasHeader(candidateHeaders, ["加边框总尺寸", "带边框总尺寸", "外框总尺寸"]) &&
      hasHeader(candidateSecondHeaders, ["型号"]);
    const hasInch = findHeaderIndex(candidateHeaders, ["寸数", "屏幕寸数", "屏幕尺寸", "显示尺寸", "inch"]) != null;
    const hasOuter = findHeaderIndex(candidateHeaders, ["外形长", "外形尺寸", "外观尺寸", "外形宽度", "outerWidth"]) != null;
    if (looksLikeTwoLineDeviceList) {
      headerRowIndex = rowIndex;
      headers = candidateHeaders;
      secondHeaders = candidateSecondHeaders;
      foundHeader = true;
      foundTwoLineDeviceList = true;
      break;
    }
    if (hasInch && hasOuter) {
      headerRowIndex = rowIndex;
      headers = candidateHeaders;
      foundHeader = true;
      break;
    }
  }

  if (!foundHeader) {
    diagnostics.push("未找到同时包含“寸数/尺寸”和“外形尺寸”的表头，已改用行内容推断。");
    const inferred = inferSizeRows(rows);
    if (!inferred.length) {
      diagnostics.push("行内容推断也未找到“xx寸”和尺寸数字组合。请检查表格是否含合并单元格、图片表格或特殊单位。");
    }
    return { items: inferred, diagnostics, rowsScanned: rows.length, mode: "inferred" };
  }

  if (foundTwoLineDeviceList) {
    const items = readTwoLineDeviceList(headers, secondHeaders, rows, headerRowIndex);
    if (items.length) {
      diagnostics.push("已按“产品名称 / 型号 / 实际物理屏幕显示尺寸 / 加边框总尺寸”两行表头识别。");
      return { items, diagnostics, rowsScanned: rows.length, mode: "device-list" };
    }
    diagnostics.push("识别到设备清单表头，但未从数据行提取出有效尺寸。");
  }

  const get = (row: unknown[], names: string[]) => {
    const index = findHeaderIndex(headers, names);
    if (index != null) return cellText(row[index]).trim();
    return "";
  };

  const items = rows.slice(headerRowIndex + 1).map((row) => {
    const outerPair = get(row, ["外形尺寸", "外观尺寸", "整机尺寸", "产品尺寸"]);
    const displayPair = get(row, ["显示区域", "显示尺寸", "显示区尺寸", "可视区域"]);
    return {
      id: nanoid(),
      inch: get(row, ["寸数", "屏幕寸数", "屏幕尺寸", "显示尺寸", "inch"]),
      screenType: get(row, ["屏幕类型", "类型", "类别", "屏类型", "screenType"]) || "常规屏",
      outerWidth: Number(get(row, ["外形长", "外形宽度", "整机宽度", "outerWidth"]) || firstNumber(outerPair)),
      outerHeight: Number(get(row, ["外形宽", "外形高度", "整机高度", "outerHeight"]) || secondNumber(outerPair)),
      displayWidth: Number(get(row, ["显示区域长", "显示宽度", "可视宽度", "displayWidth"]) || firstNumber(displayPair)),
      displayHeight: Number(get(row, ["显示区域宽", "显示高度", "可视高度", "displayHeight"]) || secondNumber(displayPair))
    };
  }).filter((item) => item.inch && item.screenType);
  if (!items.length) {
    diagnostics.push("识别到表头，但数据行未提取出有效条目，已尝试行内容推断。");
    const inferred = inferSizeRows(rows);
    return { items: inferred, diagnostics, rowsScanned: rows.length, mode: "header+inferred" };
  }
  return { items, diagnostics, rowsScanned: rows.length, mode: "header" };
}

function parseCsv(raw: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    const next = raw[index + 1];
    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

async function aiRecognizeSizeRows(filePath: string, originalName: string) {
  const settings = await readSettings();
  if (!settings.aiRecognition.enabled || !settings.aiRecognition.apiKey) {
    return { items: [] as SizeLibraryItem[], diagnostics: ["AI 识别未开启或未配置 API Key。"] };
  }

  const rows = originalName.toLowerCase().endsWith(".csv")
    ? parseCsv(await fs.readFile(filePath, "utf-8"))
    : await readXlsxFile(filePath);
  const tableText = rows
    .slice(0, 80)
    .map((row) => row.map(cellText).join(" | "))
    .join("\n")
    .slice(0, 12000);

  const response = await fetch(settings.aiRecognition.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.aiRecognition.apiKey}`
    },
    body: JSON.stringify({
      model: settings.aiRecognition.model || "deepseek-chat",
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "你是表格结构识别助手。只返回 JSON，不要解释。把输入表格识别成 {\"items\":[{\"inch\":\"55寸\",\"screenType\":\"常规屏\",\"outerWidth\":0,\"outerHeight\":0,\"displayWidth\":0,\"displayHeight\":0}]}。如果屏幕类型缺失，默认为常规屏。"
        },
        {
          role: "user",
          content: `识别以下一体机尺寸表：\n${tableText}`
        }
      ]
    })
  });

  if (!response.ok) {
    return { items: [] as SizeLibraryItem[], diagnostics: [`AI 识别请求失败：${response.status}`] };
  }
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const content = payload.choices?.[0]?.message?.content || "";
  const jsonText = content.match(/\{[\s\S]*\}/)?.[0] || content;
  try {
    const parsed = JSON.parse(jsonText) as { items?: Array<Partial<SizeLibraryItem>> };
    const items = (parsed.items || []).map((item) => ({
      id: nanoid(),
      inch: String(item.inch || ""),
      screenType: String(item.screenType || "常规屏"),
      outerWidth: Number(item.outerWidth || 0),
      outerHeight: Number(item.outerHeight || 0),
      displayWidth: Number(item.displayWidth || 0),
      displayHeight: Number(item.displayHeight || 0)
    })).filter((item) => item.inch);
    return { items, diagnostics: [`AI 识别返回 ${items.length} 条。`] };
  } catch {
    return { items: [] as SizeLibraryItem[], diagnostics: ["AI 返回内容不是可解析 JSON。"] };
  }
}

app.get(
  "/api/state",
  asyncRoute(async (_req, res) => {
    const [database, settings, sizeLibrary] = await Promise.all([readDatabase(), readSettings(), readSizeLibrary()]);
    res.json({
      database,
      settings,
      sizeLibrary,
      stats: calculateStats(database)
    });
  })
);

app.post(
  "/api/projects",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = createProject(req.body);
    database.projects.unshift(project);
    await writeDatabase(database);
    res.status(201).json(project);
  })
);

app.post(
  "/api/projects/reorder",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const ids: string[] = Array.isArray(req.body.projectIds) ? req.body.projectIds.map((id: unknown) => String(id)) : [];
    if (!ids.length) {
      res.status(400).json({ message: "请提供项目排序 ID 列表" });
      return;
    }

    const orderMap = new Map<string, number>(ids.map((id, index) => [id, index]));
    database.projects.sort((left, right) => {
      const leftOrder = orderMap.get(left.id);
      const rightOrder = orderMap.get(right.id);
      if (leftOrder == null && rightOrder == null) return 0;
      if (leftOrder == null) return 1;
      if (rightOrder == null) return -1;
      return leftOrder - rightOrder;
    });
    await writeDatabase(database);
    res.json({ ok: true, projectIds: database.projects.map((project) => project.id) });
  })
);

app.patch(
  "/api/projects/:id",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    if (project.archived && !req.body.allowArchivedEdit) {
      res.status(409).json({ message: "项目已归档，请先确认编辑归档内容。" });
      return;
    }
    assertVersion(req.body.expectedVersion, project.metadataVersion || 1);
    project.metadataVersion = (project.metadataVersion || 1) + 1;
    project.name = String(req.body.name ?? project.name).trim() || project.name;
    project.phase = String(req.body.phase ?? project.phase);
    project.note = String(req.body.note ?? project.note);
    touchProject(project);
    await writeDatabase(database);
    res.json(project);
  })
);

app.post(
  "/api/projects/:id/archive",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    project.archived = true;
    project.phase = String(req.body.phase || project.phase);
    touchProject(project);
    await writeDatabase(database);
    res.json(project);
  })
);

app.post(
  "/api/projects/:id/restore",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    project.deleted = false;
    project.archived = false;
    touchProject(project);
    await writeDatabase(database);
    res.json(project);
  })
);

app.post(
  "/api/projects/:id/items",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    if (project.archived && !req.body.allowArchivedEdit) {
      res.status(409).json({ message: "项目已归档，请先确认编辑归档内容。" });
      return;
    }
    if (req.body.id && !/^[a-zA-Z0-9_-]{8,80}$/.test(req.body.id)) {
      throw Object.assign(new Error("条目 ID 无效"), { status: 400 });
    }
    const existing = req.body.id && project.items.find((item) => item.id === req.body.id);
    if (existing) {
      const proposed = createItem(req.body);
      const fields: Array<keyof DeviceItem> = ["inch", "screenType", "quantity", "deviceMode", "interactionPurpose", "installation", "supplier", "model", "dimensions", "materialAndPalette", "extraNote"];
      if (existing.deleted || fields.some((key) => JSON.stringify(existing[key]) !== JSON.stringify(proposed[key]))) {
        throw Object.assign(new Error("此条目已在主机创建且内容有变化，请载入主机版本核对。本机输入已保留。"), { status: 409 });
      }
      res.json(existing); return;
    }
    const item = createItem(req.body);
    project.items.unshift(item);
    touchProject(project);
    await writeDatabase(database);
    res.status(201).json(item);
  })
);

app.patch(
  "/api/projects/:id/items/:itemId",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    if (project.archived && !req.body.allowArchivedEdit) {
      res.status(409).json({ message: "项目已归档，请先确认编辑归档内容。" });
      return;
    }
    const item = project.items.find((candidate) => candidate.id === param(req.params.itemId));
    if (!item) {
      res.status(404).json({ message: "一体机条目不存在" });
      return;
    }
    if (item.deleted) throw Object.assign(new Error("此条目已删除，请重新载入。"), { status: 409 });
    assertVersion(req.body.expectedVersion, item.version);
    patchItem(item, req.body);
    touchProject(project);
    await writeDatabase(database);
    res.json(item);
  })
);

app.post(
  "/api/projects/:id/items/:itemId/duplicate",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    if (project.archived && !req.body.allowArchivedEdit) throw Object.assign(new Error("项目已归档，请先开启归档编辑。"), { status: 409 });
    const source = project.items.find((candidate) => candidate.id === param(req.params.itemId));
    if (!source) {
      res.status(404).json({ message: "一体机条目不存在" });
      return;
    }
    const duplicated = createItem({
      ...source,
      quantity: source.quantity,
      attachments: { renders: [], orthographic: null }
    });
    project.items.unshift(duplicated);
    touchProject(project);
    await writeDatabase(database);
    res.status(201).json(duplicated);
  })
);

app.post(
  "/api/projects/:id/items/:itemId/delete",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    const item = project.items.find((candidate) => candidate.id === param(req.params.itemId));
    if (!item) {
      res.status(404).json({ message: "一体机条目不存在" });
      return;
    }
    if (project.archived && !req.body.allowArchivedEdit) throw Object.assign(new Error("项目已归档，请先开启归档编辑。"), { status: 409 });
    item.deleted = true;
    patchItem(item, {});
    touchProject(project);
    await writeDatabase(database);
    res.json(item);
  })
);

app.post(
  "/api/size-library/import",
  upload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "请上传尺寸清单文件" });
      return;
    }

    const result = await readSizeRows(req.file.path, req.file.originalname);
    let items = result.items;
    const diagnostics = [...result.diagnostics];
    let mode = result.mode;

    if (!items.length) {
      const aiResult = await aiRecognizeSizeRows(req.file.path, req.file.originalname);
      items = aiResult.items;
      diagnostics.push(...aiResult.diagnostics);
      if (items.length) mode = "ai";
    }

    await writeSizeLibrary({
      version: (await readSizeLibrary()).version + 1,
      items,
      importedAt: now(),
      sourceFileName: req.file.originalname
    });
    await fs.unlink(req.file.path).catch(() => undefined);
    res.json({
      imported: items.length,
      mode,
      rowsScanned: result.rowsScanned,
      diagnostics,
      preview: items.slice(0, 8)
    });
  })
);

app.patch(
  "/api/size-library/items",
  asyncRoute(async (req, res) => {
    const current = await readSizeLibrary();
    assertVersion(req.body.expectedVersion, current.version);
    const items = (Array.isArray(req.body.items) ? req.body.items : [])
      .map((item: Partial<SizeLibraryItem>) => ({
        id: item.id || nanoid(),
        inch: String(item.inch || "").trim(),
        screenType: String(item.screenType || "常规屏").trim(),
        outerWidth: Number(item.outerWidth || 0),
        outerHeight: Number(item.outerHeight || 0),
        displayWidth: Number(item.displayWidth || 0),
        displayHeight: Number(item.displayHeight || 0)
      }))
      .filter((item: SizeLibraryItem) => item.inch && item.screenType);
    await writeSizeLibrary({
      ...current,
      version: current.version + 1,
      items,
      importedAt: current.importedAt || now()
    });
    res.json({ saved: items.length, version: current.version + 1 });
  })
);

app.post(
  "/api/ai/test",
  asyncRoute(async (_req, res) => {
    const settings = await readSettings();
    if (!settings.aiRecognition.apiKey) {
      res.status(400).json({ ok: false, message: "未填写 API Key。" });
      return;
    }
    const response = await fetch(settings.aiRecognition.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.aiRecognition.apiKey}`
      },
      body: JSON.stringify({
        model: settings.aiRecognition.model || "deepseek-chat",
        temperature: 0,
        messages: [{ role: "user", content: "回复 OK，用于测试 API 是否可用。" }]
      })
    });
    if (!response.ok) {
      res.status(502).json({ ok: false, message: `AI 请求失败：${response.status}` });
      return;
    }
    res.json({ ok: true, message: "AI 连接可用。" });
  })
);

async function storeAttachment(req: express.Request, res: express.Response, type: "render" | "orthographic") {
  if (!req.file) {
    res.status(400).json({ message: "请上传文件" });
    return;
  }
  const database = await readDatabase();
  const project = findProject(database.projects, param(req.params.projectId));
  const item = project.items.find((candidate) => candidate.id === param(req.params.itemId));
  if (!item) {
    res.status(404).json({ message: "一体机条目不存在" });
    return;
  }

  if (project.archived && req.body.allowArchivedEdit !== "true") throw Object.assign(new Error("项目已归档，请先开启归档编辑。"), { status: 409 });
  const extension = path.extname(req.file.originalname).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"].includes(extension)) {
    await fs.unlink(req.file.path).catch(() => undefined);
    throw Object.assign(new Error("附件请使用 PNG/JPEG/WebP/GIF/BMP/AVIF 图片。"), { status: 400 });
  }
  const storedName = `${nanoid()}${extension}`;
  const relativeDir = attachmentRelativeDir(project, item, type);
  const absoluteDir = path.join(ATTACHMENTS_DIR, relativeDir);
  await fs.mkdir(absoluteDir, { recursive: true });
  const destination = path.join(absoluteDir, storedName);
  await moveUploadedFile(req.file.path, destination);
  const attachment = {
    id: nanoid(),
    fileName: req.file.originalname,
    storedName,
    url: `/attachments/${relativeDir.replace(/\\/g, "/")}/${storedName}`,
    size: req.file.size,
    uploadedAt: now()
  };

  if (type === "render") {
    item.attachments.renders.push(attachment);
  } else {
    item.attachments.orthographic = attachment;
  }
  patchItem(item, {});
  touchProject(project);
  await writeDatabase(database);
  res.status(201).json(attachment);
}

app.post(
  "/api/uploads/:projectId/:itemId/render",
  upload.single("file"),
  asyncRoute((req, res) => storeAttachment(req, res, "render"))
);

app.post(
  "/api/uploads/:projectId/:itemId/orthographic",
  upload.single("file"),
  asyncRoute((req, res) => storeAttachment(req, res, "orthographic"))
);

app.post(
  "/api/projects/:projectId/items/:itemId/attachments/:attachmentId/delete",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.projectId));
    const item = project.items.find((candidate) => candidate.id === param(req.params.itemId));
    if (!item) {
      res.status(404).json({ message: "一体机条目不存在" });
      return;
    }
    const found = findAttachment(item, param(req.params.attachmentId));
    if (!found) {
      res.status(404).json({ message: "附件不存在" });
      return;
    }

    const absolutePath = attachmentPath(found.file);
    if (project.archived && !req.body.allowArchivedEdit) throw Object.assign(new Error("项目已归档，请先开启归档编辑。"), { status: 409 });
    if (found.kind === "render") {
      item.attachments.renders.splice(found.renderIndex, 1);
    } else {
      item.attachments.orthographic = null;
    }
    await fs.rm(absolutePath, { force: true });
    patchItem(item, {});
    touchProject(project);
    await writeDatabase(database);
    res.json({ ok: true });
  })
);

app.post(
  "/api/projects/:projectId/items/:itemId/attachments/:attachmentId/reveal",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.projectId));
    const item = project.items.find((candidate) => candidate.id === param(req.params.itemId));
    if (!item) {
      res.status(404).json({ message: "一体机条目不存在" });
      return;
    }
    const found = findAttachment(item, param(req.params.attachmentId));
    if (!found) {
      res.status(404).json({ message: "附件不存在" });
      return;
    }

    const absolutePath = attachmentPath(found.file);
    await fs.access(absolutePath);
    if (process.env.WORKBENCH_SHARED === "true") throw Object.assign(new Error("共享服务请在浏览器打开或下载附件。"), { status: 400 });
    revealInFileManager(absolutePath);
    res.json({ ok: true, path: absolutePath });
  })
);

app.get(
  "/api/export/all.csv",
  asyncRoute(async (_req, res) => {
    const database = await readDatabase();
    sendCsv(res, "全部项目明细.csv", allProjectsCsv(database));
  })
);

app.get(
  "/api/export/full.zip",
  asyncRoute(async (_req, res) => {
    const zip = await createFullPackageZip();
    const buffer = zip.toBuffer();
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="museum-workbench-full-${stamp()}.zip"`);
    res.send(buffer);
  })
);

app.post(
  "/api/import/full-package",
  transferUpload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ message: "请上传完整数据包 ZIP 文件" });
      return;
    }
    if (!req.file.originalname.toLowerCase().endsWith(".zip")) {
      await fs.unlink(req.file.path).catch(() => undefined);
      res.status(400).json({ message: "请上传 .zip 格式的完整数据包。" });
      return;
    }

    const zip = new AdmZip(req.file.path);
    const { database, settings, sizeLibrary } = validateTransferPackage(zip);
    const localizedSettings = localizeSettings(settings);
    const backupZip = await createFullPackageZip();
    await fs.mkdir(BACKUPS_DIR, { recursive: true });
    backupZip.writeZip(path.join(BACKUPS_DIR, `full-package-before-import-${stamp()}.zip`));

    await fs.rm(DATA_DIR, { recursive: true, force: true });
    await fs.rm(ATTACHMENTS_DIR, { recursive: true, force: true });
    await ensureRuntimeFiles();
    await writeZipEntries(zip, ROOT_DIR);
    await writeDatabase(database, false);
    await writeSettings(localizedSettings);
    await writeSizeLibrary(sizeLibrary);
    await fs.unlink(req.file.path).catch(() => undefined);

    res.json({
      ok: true,
      importedProjects: database.projects.length,
      importedItems: database.projects.reduce((sum, project) => sum + project.items.length, 0),
      importedSizeItems: sizeLibrary.items.length,
      importedAttachments: zip.getEntries().filter((entry) => !entry.isDirectory && entry.entryName.replace(/\\/g, "/").startsWith("attachments/")).length
    });
  })
);

app.get(
  "/api/export/project/:id.csv",
  asyncRoute(async (req, res) => {
    const database = await readDatabase();
    const project = findProject(database.projects, param(req.params.id));
    sendCsv(res, `${project.name}.csv`, projectRows([project]));
  })
);

app.get(
  "/api/export/by-inch.csv",
  asyncRoute(async (_req, res) => {
    const database = await readDatabase();
    sendCsv(res, "寸数统计.csv", statsCsv("寸数", calculateStats(database).quantityByInch));
  })
);

app.get(
  "/api/export/by-device-mode.csv",
  asyncRoute(async (_req, res) => {
    const database = await readDatabase();
    sendCsv(res, "设备方式统计.csv", statsCsv("设备方式", calculateStats(database).quantityByDeviceMode));
  })
);

app.patch(
  "/api/settings",
  asyncRoute(async (req, res) => {
    const current = await readSettings();
    assertVersion(req.body.expectedVersion, current.version);
    const { expectedVersion: _expectedVersion, ...patch } = req.body;
    const next: Settings = {
      ...current,
      ...patch,
      version: current.version + 1,
      dataDirectory: DATA_DIR,
      attachmentDirectory: ATTACHMENTS_DIR,
      autoSave: { ...current.autoSave, ...req.body.autoSave },
      backup: { ...current.backup, ...req.body.backup },
      deleteProtection: { ...current.deleteProtection, ...req.body.deleteProtection },
      aiRecognition: { ...current.aiRecognition, ...req.body.aiRecognition }
    };
    await writeSettings(next);
    res.json(next);
  })
);

app.get(
  "/api/backups",
  asyncRoute(async (_req, res) => {
    const files = (await fs.readdir(BACKUPS_DIR)).filter((name) => name.endsWith(".json")).sort().reverse();
    res.json(files);
  })
);

app.use(express.static(clientDist));
app.get("*", async (_req, res, next) => {
  try {
    await fs.access(path.join(clientDist, "index.html"));
    res.sendFile(path.join(clientDist, "index.html"));
  } catch {
    next();
  }
});

app.use((error: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(error.status || 500).json({ message: error.message || "服务器错误" });
});

const upstream = process.env.WORKBENCH_UPSTREAM_URL;
if (!upstream) await ensureRuntimeFiles();
const server = (upstream ? viewerGateway(upstream) : app).listen(port, host, () => {
  console.log(`API running at http://${host}:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    closeChangeStreams();
    server.close(() => process.exit(0));
  });
}
