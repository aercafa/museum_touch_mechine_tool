import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DashboardStats } from "../types/domain";
import { EmptyState } from "./Feedback";

export function StatsView({ stats }: { stats: DashboardStats }) {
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
        <ChartCard title="按寸数 / 屏幕类型统计" data={stats.quantityByInch} />
        <ChartCard title="按设备方式统计" data={stats.quantityByDeviceMode} />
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

function ChartCard({ title, data }: { title: string; data: Array<{ name: string; quantity: number }> }) {
  return (
    <div className="chart-card">
      <h2>{title}</h2>
      {data.length ? (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={data} margin={{ top: 16, right: 16, left: 0, bottom: 56 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" angle={-25} textAnchor="end" interval={0} height={70} />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="quantity" fill="#2563eb" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <EmptyState title="暂无统计数据" description="录入一体机条目后，这里会显示柱状图。" />
      )}
    </div>
  );
}
