import type { DashboardStats, Database, DeviceItem, InchStatDatum, ScreenCategory, ScreenShareDatum } from "./types.js";

const screenCategoryLabels: Record<ScreenCategory, string> = {
  regular: "常规屏",
  bar: "长条屏",
  round: "圆形屏",
  custom: "自定义"
};

export function calculateStats(database: Database): DashboardStats {
  const activeProjects = database.projects.filter((project) => !project.deleted);
  const activeItems = activeProjects.flatMap((project) => project.items.filter((item) => !item.deleted));
  const totalDeviceQuantity = activeItems.reduce((sum, item) => sum + quantityOf(item), 0);
  const quantityByDeviceMode = summarizeBy(activeItems, (item) => item.deviceMode || "未填写");
  const inchStats = summarizeByInch(activeItems);
  const quantityByInchByCategory = {
    regular: summarizeByInch(activeItems.filter((item) => screenCategory(item.screenType) === "regular")),
    bar: summarizeByInch(activeItems.filter((item) => screenCategory(item.screenType) === "bar")),
    round: summarizeByInch(activeItems.filter((item) => screenCategory(item.screenType) === "round")),
    custom: summarizeByInch(activeItems.filter((item) => screenCategory(item.screenType) === "custom"))
  };
  const screenCategories = summarizeScreenCategories(activeItems);
  const screenShare = summarizeScreenShare(activeItems);

  return {
    projectCount: activeProjects.length,
    archivedProjectCount: activeProjects.filter((project) => project.archived).length,
    totalDeviceQuantity,
    deviceModeCount: quantityByDeviceMode.length,
    quantityByInch: inchStats,
    quantityByInchByCategory,
    screenCategories,
    screenShare,
    quantityByDeviceMode
  };
}

function summarizeBy(items: DeviceItem[], keyFor: (item: DeviceItem) => string) {
  const map = new Map<string, number>();
  for (const item of items) {
    const key = keyFor(item);
    map.set(key, (map.get(key) || 0) + quantityOf(item));
  }
  return Array.from(map, ([name, quantity]) => ({ name, quantity }))
    .sort((left, right) => right.quantity - left.quantity || left.name.localeCompare(right.name, "zh-Hans-CN"));
}

function summarizeByInch(items: DeviceItem[]): InchStatDatum[] {
  const groups = new Map<string, DeviceItem[]>();
  for (const item of items) {
    const inch = normalizeInch(item.inch || "未填写");
    const group = groups.get(inch) || [];
    group.push(item);
    groups.set(inch, group);
  }

  return Array.from(groups, ([inch, groupItems]) => {
    const quantity = groupItems.reduce((sum, item) => sum + quantityOf(item), 0);
    const categoryTotals = new Map<ScreenCategory, number>();
    const typeTotals = new Map<string, number>();

    for (const item of groupItems) {
      const category = screenCategory(item.screenType);
      const screenType = item.screenType || "未填写";
      categoryTotals.set(category, (categoryTotals.get(category) || 0) + quantityOf(item));
      typeTotals.set(screenType, (typeTotals.get(screenType) || 0) + quantityOf(item));
    }

    const category = Array.from(categoryTotals)
      .sort((left, right) => right[1] - left[1] || categoryOrder(left[0]) - categoryOrder(right[0]))[0]?.[0] || "custom";
    const screenTypes = Array.from(typeTotals, ([name, itemQuantity]) => ({ name, quantity: itemQuantity }))
      .sort((left, right) => right.quantity - left.quantity || left.name.localeCompare(right.name, "zh-Hans-CN"));

    return {
      name: inch,
      inch,
      quantity,
      category,
      details: screenTypes.map((item) => `${item.name} x ${item.quantity}`).join(" · "),
      screenTypes
    };
  }).sort((left, right) => inchValue(left.inch) - inchValue(right.inch) || left.inch.localeCompare(right.inch, "zh-Hans-CN"));
}

function summarizeScreenShare(items: DeviceItem[]): ScreenShareDatum[] {
  const totals: Record<ScreenCategory, number> = {
    regular: 0,
    bar: 0,
    round: 0,
    custom: 0
  };

  for (const item of items) {
    totals[screenCategory(item.screenType)] += quantityOf(item);
  }

  const hasRound = totals.round > 0;
  const customTotal = totals.custom + totals.round;
  const rows: ScreenShareDatum[] = [
    { category: "regular", name: screenCategoryLabels.regular, quantity: totals.regular },
    { category: "bar", name: screenCategoryLabels.bar, quantity: totals.bar },
    { category: hasRound ? "round" : "custom", name: hasRound ? "自定义（含圆形屏）" : screenCategoryLabels.custom, quantity: customTotal }
  ];
  return rows.filter((item) => item.quantity > 0);
}

function summarizeScreenCategories(items: DeviceItem[]) {
  const totals: Record<ScreenCategory, number> = {
    regular: 0,
    bar: 0,
    round: 0,
    custom: 0
  };

  for (const item of items) {
    totals[screenCategory(item.screenType)] += quantityOf(item);
  }

  return (Object.keys(totals) as ScreenCategory[])
    .map((category) => ({
      category,
      name: screenCategoryLabels[category],
      quantity: totals[category]
    }))
    .filter((item) => item.quantity > 0)
    .sort((left, right) => categoryOrder(left.category) - categoryOrder(right.category));
}

function quantityOf(item: DeviceItem) {
  return Math.max(0, Number(item.quantity || 0));
}

function normalizeInch(value: string) {
  return value
    .replace(/[（(][^)）]*[)）]/g, "")
    .replace(/\s+/g, "")
    .trim() || "未填写";
}

function screenCategory(screenType: string): ScreenCategory {
  if (/常规/.test(screenType)) return "regular";
  if (/条|长条/.test(screenType)) return "bar";
  if (/圆|圆形/.test(screenType)) return "round";
  return "custom";
}

function inchValue(name: string) {
  const value = Number.parseFloat(name.match(/\d+(?:\.\d+)?/)?.[0] || "");
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function categoryOrder(category: ScreenCategory) {
  return ["regular", "round", "bar", "custom"].indexOf(category);
}
