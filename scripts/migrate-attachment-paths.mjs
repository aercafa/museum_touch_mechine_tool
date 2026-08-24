import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const attachmentsDir = path.join(root, "attachments");
const databasePath = path.join(root, "data", "database.json");
const backupsDir = path.join(root, "backups");

function safeSegment(value, fallback) {
  const safe = String(value || "")
    .normalize("NFKD")
    .replace(/寸/g, "in")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return safe || fallback;
}

function shortId(id) {
  return safeSegment(id, "id").slice(0, 8);
}

function screenTypeSegment(screenType) {
  if (String(screenType || "").includes("常规")) return "standard";
  if (String(screenType || "").includes("条")) return "bar";
  return safeSegment(screenType, "custom");
}

function attachmentRelativeDir(project, item, type) {
  const projectDir = `project_${shortId(project.id)}`;
  const inch = safeSegment(item.inch, "unknown").replace(/in$/i, "in");
  const itemDir = `item_${inch}_${screenTypeSegment(item.screenType)}_${shortId(item.id)}`;
  return path.join(projectDir, itemDir, type === "render" ? "render" : "ortho");
}

function attachmentPathFromUrl(url) {
  const relativeUrl = decodeURIComponent(String(url || "").replace(/^\/attachments\//, ""));
  const absolutePath = path.resolve(attachmentsDir, relativeUrl);
  const rootPath = path.resolve(attachmentsDir);
  if (absolutePath !== rootPath && !absolutePath.startsWith(`${rootPath}${path.sep}`)) {
    throw new Error(`Unsafe attachment path: ${url}`);
  }
  return absolutePath;
}

async function moveAttachment(project, item, file, type) {
  if (!file?.url || !file?.storedName) return false;
  const source = attachmentPathFromUrl(file.url);
  const relativeDir = attachmentRelativeDir(project, item, type);
  const destinationDir = path.join(attachmentsDir, relativeDir);
  const destination = path.join(destinationDir, file.storedName);
  const nextUrl = `/attachments/${relativeDir.replace(/\\/g, "/")}/${file.storedName}`;

  if (file.url === nextUrl) return false;
  await fs.mkdir(destinationDir, { recursive: true });
  try {
    if (source !== destination) {
      await fs.rename(source, destination);
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    try {
      await fs.access(destination);
    } catch {
      throw error;
    }
  }
  file.url = nextUrl;
  return true;
}

function timestamp() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

const raw = await fs.readFile(databasePath, "utf-8");
const database = JSON.parse(raw);
await fs.mkdir(backupsDir, { recursive: true });
const backupPath = path.join(backupsDir, `database-before-attachment-paths-${timestamp()}.json`);
await fs.writeFile(backupPath, raw, "utf-8");

let moved = 0;
for (const project of database.projects || []) {
  for (const item of project.items || []) {
    for (const file of item.attachments?.renders || []) {
      if (await moveAttachment(project, item, file, "render")) moved += 1;
    }
    if (item.attachments?.orthographic) {
      if (await moveAttachment(project, item, item.attachments.orthographic, "orthographic")) moved += 1;
    }
  }
}

if (moved > 0) {
  await fs.writeFile(databasePath, JSON.stringify(database, null, 2), "utf-8");
}

console.log(JSON.stringify({ moved, backupPath }, null, 2));
