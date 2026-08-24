import type { Database } from "./types.js";

export function calculateStats(database: Database) {
  const activeProjects = database.projects.filter((project) => !project.deleted);
  const activeItems = activeProjects.flatMap((project) => project.items.filter((item) => !item.deleted));
  const totalDeviceQuantity = activeItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const quantityByInchMap = new Map<string, number>();
  const quantityByDeviceModeMap = new Map<string, number>();

  for (const item of activeItems) {
    const inchKey = `${item.inch || "未填写"} / ${item.screenType || "未填写"}`;
    quantityByInchMap.set(inchKey, (quantityByInchMap.get(inchKey) || 0) + Number(item.quantity || 0));
    const modeKey = item.deviceMode || "未填写";
    quantityByDeviceModeMap.set(modeKey, (quantityByDeviceModeMap.get(modeKey) || 0) + Number(item.quantity || 0));
  }

  return {
    projectCount: activeProjects.length,
    archivedProjectCount: activeProjects.filter((project) => project.archived).length,
    totalDeviceQuantity,
    deviceModeCount: quantityByDeviceModeMap.size,
    quantityByInch: Array.from(quantityByInchMap, ([name, quantity]) => ({ name, quantity })),
    quantityByDeviceMode: Array.from(quantityByDeviceModeMap, ([name, quantity]) => ({ name, quantity }))
  };
}
