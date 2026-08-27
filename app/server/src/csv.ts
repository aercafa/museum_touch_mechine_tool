import type { Database, DeviceItem, Project } from "./types.js";

const headers = [
  "项目名称",
  "项目阶段",
  "是否归档",
  "一体机寸数",
  "屏幕类型",
  "设备方式",
  "数量",
  "用途/交互形式",
  "安装方式",
  "供应商",
  "型号",
  "外形长",
  "外形宽",
  "显示区域长",
  "显示区域宽",
  "是否自定义尺寸参数",
  "材质和色板信息",
  "补充信息"
];

function escapeCsv(value: unknown) {
  const text = String(value ?? "");
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function row(project: Project, item: DeviceItem) {
  return [
    project.name,
    project.phase,
    project.archived ? "是" : "否",
    item.inch,
    item.screenType,
    item.deviceMode,
    item.quantity,
    item.interactionPurpose,
    item.installation,
    item.supplier,
    item.model,
    item.dimensions.outerWidth,
    item.dimensions.outerHeight,
    item.dimensions.displayWidth,
    item.dimensions.displayHeight,
    item.dimensions.customized ? "是" : "否",
    item.materialAndPalette,
    item.extraNote
  ].map(escapeCsv).join(",");
}

export function projectRows(projects: Project[]) {
  const rows = projects
    .filter((project) => !project.deleted)
    .flatMap((project) => project.items.filter((item) => !item.deleted).map((item) => row(project, item)));
  return `\uFEFF${headers.join(",")}\n${rows.join("\n")}`;
}

export function allProjectsCsv(database: Database) {
  return projectRows(database.projects);
}

export function statsCsv(title: string, rows: Array<{ name: string; quantity: number; details?: string }>) {
  const hasDetails = rows.some((item) => item.details);
  const header = hasDetails ? `${title},数量,明细` : `${title},数量`;
  const body = rows.map((item) => {
    const cells = [escapeCsv(item.name), item.quantity];
    if (hasDetails) cells.push(escapeCsv(item.details || ""));
    return cells.join(",");
  }).join("\n");
  return `\uFEFF${header}\n${body}`;
}
