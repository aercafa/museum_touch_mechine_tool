import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardStats, InchStatDatum, QuantityDatum, ScreenCategory, ScreenShareDatum } from "../types/domain";
import { EmptyState } from "./Feedback";

const screenCategoryMeta: Record<ScreenCategory, { label: string; color: string }> = {
  regular: { label: "常规屏", color: "#2563eb" },
  bar: { label: "长条屏", color: "#10b981" },
  round: { label: "圆形屏", color: "#f59e0b" },
  custom: { label: "自定义", color: "#64748b" }
};

export function StatsView({ stats }: { stats: DashboardStats }) {
  const [screenFilter, setScreenFilter] = useState<ScreenCategory | "all">("all");
  const quantityByInch = screenFilter === "all" ? stats.quantityByInch : stats.quantityByInchByCategory[screenFilter];
  const availableCategories = stats.screenCategories.map((item) => item.category);

  return (
    <div className="view-shell">
      <div className="view-header">
        <div>
          <h1>一体机统计信息</h1>
          <p>按项目、寸数和设备方式快速查看当前工作台数据。</p>
        </div>
      </div>

      <div className="stat-grid">
        <StatCard label="项目总数" value={stats.projectCount} />
        <StatCard label="一体机总数量" value={stats.totalDeviceQuantity} />
        <StatCard label="已归档项目" value={stats.archivedProjectCount} />
        <StatCard label="设备方式数量" value={stats.deviceModeCount} />
      </div>

      <div className="chart-grid">
        <ChartCard
          title="按寸数 / 屏幕类型统计"
          data={quantityByInch}
          colorByCategory
          filterSlot={
            <div className="screen-filter-stack">
              <div className="screen-filter-row">
                <button className={screenFilter === "all" ? "active" : ""} onClick={() => setScreenFilter("all")}>全部</button>
                {availableCategories.map((category) => (
                  <button
                    key={category}
                    className={screenFilter === category ? "active" : ""}
                    style={{ "--chip-color": screenCategoryMeta[category].color } as CSSProperties}
                    onClick={() => setScreenFilter(category)}
                  >
                    {screenCategoryMeta[category].label}
                  </button>
                ))}
              </div>
              <small>同寸数已由后端合并；具体屏幕类型可悬停柱体查看。</small>
            </div>
          }
        />
        <ChartCard title="按设备方式统计" data={stats.quantityByDeviceMode} />
        <PieCard title="屏幕类型占比" data={stats.screenShare} />
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ChartCard({
  title,
  data,
  colorByCategory = false,
  filterSlot
}: {
  title: string;
  data: Array<QuantityDatum | InchStatDatum>;
  colorByCategory?: boolean;
  filterSlot?: ReactNode;
}) {
  const maxQuantity = Math.max(...data.map((item) => item.quantity), 1);
  const axisMax = niceAxisMax(maxQuantity);

  return (
    <div className="chart-card">
      <div className="chart-title-row">
        <h2>{title}</h2>
        {filterSlot}
      </div>
      {data.length ? (
        <ResponsiveContainer width="100%" height={400}>
          <BarChart data={data} margin={{ top: 30, right: 20, left: 2, bottom: 68 }} barCategoryGap="24%">
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" angle={-25} textAnchor="end" interval={0} height={70} />
            <YAxis allowDecimals={false} domain={[0, axisMax]} tickCount={6} />
            <Tooltip content={<ChartTooltip />} />
            <Bar dataKey="quantity" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={96}>
              {colorByCategory && data.map((item) => (
                <Cell key={item.name} fill={screenCategoryMeta[("category" in item && item.category) || "custom"].color} />
              ))}
              <LabelList dataKey="quantity" position="top" className="bar-value-label" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <EmptyState title="暂无统计数据" description="录入一体机条目后，这里会显示柱状图。" />
      )}
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label
}: {
  active?: boolean;
  payload?: Array<{ value?: number; payload?: { details?: string } }>;
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="chart-tooltip">
      <strong>{label}</strong>
      <span>数量：{item.value || 0}</span>
      {item.payload?.details && <small>{item.payload.details}</small>}
    </div>
  );
}

function PieCard({ title, data }: { title: string; data: ScreenShareDatum[] }) {
  const total = data.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div className="chart-card pie-card">
      <div className="chart-title-row">
        <h2>{title}</h2>
      </div>
      {data.length ? (
        <div className="pie-layout">
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={data}
                dataKey="quantity"
                nameKey="name"
                innerRadius={70}
                outerRadius={112}
                paddingAngle={3}
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
              >
                {data.map((item) => <Cell key={item.name} fill={screenCategoryMeta[item.category].color} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="pie-legend">
            {data.map((item) => (
              <div key={item.name}>
                <i style={{ background: screenCategoryMeta[item.category].color }} />
                <span>{item.name}</span>
                <strong>{item.quantity} 台</strong>
              </div>
            ))}
            <p>合计 {total} 台一体机</p>
          </div>
        </div>
      ) : (
        <EmptyState title="暂无统计数据" description="录入不同屏幕类型后，这里会显示占比。" />
      )}
    </div>
  );
}

function niceAxisMax(value: number) {
  if (value <= 5) return 5;
  if (value <= 10) return 10;
  if (value <= 20) return 20;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}
