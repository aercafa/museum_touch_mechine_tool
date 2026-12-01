import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { AttachmentFile, DeviceItem, PresentationPayload, Project } from "../../../shared/src/domain";
import { useLiveUpdates } from "../hooks/useLiveUpdates";
import { StatsView } from "./StatsView";
import "../presentation.css";

const quantity = (project: Project) => project.items.reduce((total, item) => total + Number(item.quantity || 0), 0);
const photos = (project: Project) => project.items.flatMap((item) => item.attachments.renders);
const displayDate = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });

export function PresentationView() {
  const live = useLiveUpdates("presentation");
  const { data, error, isLoading, refetch } = useQuery<PresentationPayload>({
    queryKey: ["presentation"],
    queryFn: async () => {
      const response = await fetch("/api/presentation/state", { signal: AbortSignal.timeout(10000), cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "主机连接失败");
      return payload;
    },
    refetchInterval: live ? 15000 : 3000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    retry: 0,
    networkMode: "always"
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [phase, setPhase] = useState("");
  const [report, setReport] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [image, setImage] = useState<{ file: AttachmentFile; label: string } | null>(null);
  const [hostInput, setHostInput] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const projects = data?.projects || [];
  const selected = projects.find((project) => project.id === selectedId) || null;
  const phases = [...new Set(projects.map((project) => project.phase))];
  const filtered = useMemo(() => projects.filter((project) => (!phase || project.phase === phase) && `${project.name} ${project.note}`.toLowerCase().includes(search.trim().toLowerCase())), [projects, phase, search]);

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") { if (image) setImage(null); else setReport(false); }
      if (!report || image || !selected) return;
      const index = projects.findIndex((project) => project.id === selected.id);
      if (event.key === "ArrowRight" && projects[index + 1]) setSelectedId(projects[index + 1].id);
      if (event.key === "ArrowLeft" && projects[index - 1]) setSelectedId(projects[index - 1].id);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [report, image, selected, projects]);

  function choose(id: string | null) { setSelectedId(id); setShowStats(false); }
  function openHost() {
    try {
      const url = new URL(hostInput.includes("://") ? hostInput : `https://${hostInput}`);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("请填写有效的主机网址。");
      if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("这个地址仍指向当前电脑，请填写 Windows 主机的共享地址。");
      window.location.assign(new URL("/", url.origin).href);
    } catch (cause) { setConnectionError(cause instanceof Error ? cause.message : "主机地址无效"); }
  }

  if (isLoading && !data) return <div className="presentation-loading">正在连接项目主机…</div>;
  if (!data) return <div className="presentation-loading"><h1>服务器暂时离线或尚未连接</h1><p>{error?.message || "请检查 Windows 主机是否开机、网络是否连通。"}</p><button onClick={() => refetch()}>重新连接</button><p>其他电脑上的 127.0.0.1 指向该电脑自身，请使用主机的共享地址或配置观看端。</p></div>;

  return <div className={`presentation-app ${report ? "report-mode" : ""}`}>
    <header className="presentation-header">
      <a className="presentation-brand" href="/">文博交互终端<span>项目档案 · 展示与汇报</span></a>
      <div className="presentation-source"><i className={error ? "offline-dot" : ""} />{error ? "主机离线 · 当前为上次接收的资料" : live ? "与主机实时连接" : "正在获取主机更新"}<small>{data.source.label} · {data.source.id.slice(0, 8)}{data.connectedHost ? ` · ${data.connectedHost}` : ""}</small></div>
      <div className="presentation-actions"><button onClick={() => refetch()}>刷新资料</button><button className="presentation-primary" onClick={() => setReport(!report)}>{report ? "退出汇报" : "汇报模式"}</button>{data.canEdit && !report && <a className="presentation-edit" href="/edit">维护项目</a>}</div>
    </header>
    {error && <div className="presentation-offline" role="alert">服务器暂时离线，以下资料尚未更新。主机恢复后会自动连接。{error.message}</div>}
    <div className="presentation-body">
      {!report && <aside className="presentation-sidebar">
        <div className="presentation-nav"><button className={!selectedId && !showStats ? "selected" : ""} onClick={() => choose(null)}>全部项目<span>{projects.length}</span></button><button className={showStats ? "selected" : ""} onClick={() => setShowStats(true)}>设备分布</button></div>
        <label className="presentation-search">查找项目<input aria-label="查找项目" value={search} placeholder="项目名称或备注" onChange={(event) => setSearch(event.target.value)} /></label>
        <select className="presentation-filter" aria-label="按阶段筛选" value={phase} onChange={(event) => setPhase(event.target.value)}><option value="">全部阶段</option>{phases.map((value) => <option key={value}>{value}</option>)}</select>
        <div className="presentation-project-list">{filtered.map((project) => <button className={selectedId === project.id ? "selected" : ""} key={project.id} onClick={() => choose(project.id)}><strong>{project.name}</strong><span>{project.phase} · {quantity(project)} 台{project.archived ? " · 已归档" : ""}</span></button>)}</div>
        <small className="presentation-footnote">接收于 {displayDate(data.syncedAt)}<br />资料更新后自动呈现</small>
      </aside>}
      <main className="presentation-main">
        {!projects.length ? <section className="presentation-empty"><span className="presentation-eyebrow">连接与数据源</span><h1>当前连接的数据源尚无项目</h1><p>如果你在 Mac 或其他终端打开 localhost，这是一份独立数据源。主机资料不会随 GitHub 源码或 Docker 镜像自动复制。</p><p>观看与汇报请打开 Windows 主机的共享网址，或使用观看端部署并填写主机地址。</p><label>Windows 主机共享地址<input placeholder="https://主机名.尾网名.ts.net" value={hostInput} onChange={(event) => setHostInput(event.target.value)} /></label><button className="presentation-primary" onClick={openHost}>前往主机项目展示</button>{connectionError && <p role="alert">{connectionError}</p>}{data.canEdit && <a href="/edit">这是新的资料主机？进入维护页导入完整数据包</a>}</section>
          : showStats ? <StatsView stats={data.stats} />
          : selected ? <>
            <div className="presentation-breadcrumb"><button onClick={() => choose(null)}>全部项目</button><span>/</span><span>{selected.name}</span></div>
            <section className="presentation-project-heading"><div><span className="presentation-eyebrow">项目档案</span><h1>{selected.name}</h1><div className="presentation-tags"><span>{selected.phase}</span>{selected.archived && <span>已归档</span>}<span>{selected.items.length} 种设备配置</span><span>{quantity(selected)} 台设备</span></div></div><span className="presentation-updated">项目更新于<br />{displayDate(selected.updatedAt)}</span></section>
            {selected.note && <section className="presentation-project-note"><h2>项目说明</h2><p>{selected.note}</p></section>}
            <div className="presentation-section-heading"><h2>设备配置与设计资料</h2><span>效果图与三视图可点击放大</span></div>
            <div className="presentation-configs">{selected.items.map((item, index) => <DeviceDisplay key={item.id} item={item} index={index} onImage={(file, label) => setImage({ file, label })} />)}</div>
            {report && <div className="presentation-report-nav"><button disabled={projects[0]?.id === selected.id} onClick={() => { const at = projects.findIndex((project) => project.id === selected.id); if (projects[at - 1]) choose(projects[at - 1].id); }}>上一项目</button><span>← → 切换项目 · Esc 退出汇报</span><button disabled={projects[projects.length - 1]?.id === selected.id} onClick={() => { const at = projects.findIndex((project) => project.id === selected.id); if (projects[at + 1]) choose(projects[at + 1].id); }}>下一项目</button></div>}
          </> : <>
            <section className="presentation-overview-heading"><div><span className="presentation-eyebrow">项目资料中心</span><h1>项目一览</h1><p>查看项目进度、设备配置与设计成果</p></div><div className="presentation-summary"><div><strong>{data.stats.projectCount}</strong><span>项目</span></div><div><strong>{data.stats.totalDeviceQuantity}</strong><span>设备</span></div><div><strong>{data.stats.archivedProjectCount}</strong><span>已归档</span></div></div></section>
            <div className="presentation-project-grid">{filtered.map((project) => { const cover = photos(project)[0] || project.items.find((item) => item.attachments.orthographic)?.attachments.orthographic; return <button className="presentation-project-card" key={project.id} onClick={() => choose(project.id)}><div className="presentation-cover">{cover ? <img src={cover.url} alt={`${project.name}设计预览`} loading="lazy" /> : <div className="presentation-no-cover"><span>项目档案</span><strong>{project.name.slice(0, 2)}</strong></div>}<span className="presentation-phase">{project.phase}</span></div><div className="presentation-card-copy"><h2>{project.name}</h2><p>{project.note || `${project.items.length} 种设备配置 · 设计资料与规格`}</p><footer><span>{quantity(project)} 台设备</span><span>查看项目 →</span></footer></div></button>; })}</div>
            {!filtered.length && <p>没有匹配的项目，请调整搜索或阶段筛选。</p>}
          </>}
      </main>
    </div>
    {image && <div className="presentation-lightbox" role="dialog" aria-modal="true" aria-label={image.label} onClick={() => setImage(null)}><button aria-label="关闭大图" onClick={() => setImage(null)}>关闭 ×</button><figure onClick={(event) => event.stopPropagation()}><img src={image.file.url} alt={image.label} /><figcaption>{image.label}</figcaption></figure></div>}
  </div>;
}

function DeviceDisplay({ item, index, onImage }: { item: DeviceItem; index: number; onImage: (file: AttachmentFile, label: string) => void }) {
  const fields = [["设备方式", item.deviceMode], ["安装方式", item.installation], ["用途 / 交互形式", item.interactionPurpose], ["供应商", item.supplier], ["型号", item.model], ["外形尺寸", `${item.dimensions.outerWidth} × ${item.dimensions.outerHeight} mm`], ["显示区域", `${item.dimensions.displayWidth} × ${item.dimensions.displayHeight} mm`]];
  return <article className="presentation-device"><header><span className="presentation-device-number">{String(index + 1).padStart(2, "0")}</span><div><h3>{item.inch} · {item.screenType}</h3><p>{item.deviceMode || "设备配置"}</p></div><strong>{item.quantity}<small>台</small></strong></header>
    <div className="presentation-device-content"><div><dl>{fields.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{item.materialAndPalette && <div className="presentation-device-note"><h4>材质与色板</h4><p>{item.materialAndPalette}</p></div>}{item.extraNote && <div className="presentation-device-note"><h4>补充说明</h4><p>{item.extraNote}</p></div>}</div>
      <div className="presentation-gallery">{item.attachments.renders.map((file, at) => <button key={file.id} onClick={() => onImage(file, `效果图 ${at + 1} · ${item.inch} ${item.screenType}`)}><img src={file.url} alt={`效果图 ${at + 1}`} loading="lazy" /><span>效果图 {at + 1} ↗</span></button>)}{item.attachments.orthographic && <button className="orthographic" onClick={() => onImage(item.attachments.orthographic!, `三视图 · ${item.inch} ${item.screenType}`)}><img src={item.attachments.orthographic.url} alt="三视图" loading="lazy" /><span>三视图 ↗</span></button>}{!item.attachments.renders.length && !item.attachments.orthographic && <div className="presentation-no-images">暂无设计配图</div>}</div>
    </div></article>;
}
