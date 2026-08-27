import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useDraft } from "../hooks/useDraft";
import type { AttachmentFile, DeviceItem, Project, Settings, SizeLibraryItem } from "../types/domain";
import { api, exportUrl } from "../utils/api";
import { EmptyState } from "./Feedback";

const blankDimensions = {
  outerWidth: 0,
  outerHeight: 0,
  displayWidth: 0,
  displayHeight: 0,
  customized: false
};

const blankItem: Partial<DeviceItem> = {
  inch: "",
  screenType: "",
  quantity: 1,
  deviceMode: "",
  interactionPurpose: "",
  installation: "",
  supplier: "",
  model: "",
  dimensions: blankDimensions,
  materialAndPalette: "",
  extraNote: ""
};

function itemToForm(item: DeviceItem): Partial<DeviceItem> {
  return {
    inch: item.inch,
    screenType: item.screenType,
    quantity: item.quantity,
    deviceMode: item.deviceMode,
    interactionPurpose: item.interactionPurpose,
    installation: item.installation,
    supplier: item.supplier,
    model: item.model,
    dimensions: { ...item.dimensions },
    materialAndPalette: item.materialAndPalette,
    extraNote: item.extraNote
  };
}

const projectFieldLabels: Record<"name" | "phase" | "note", string> = {
  name: "项目名称",
  phase: "阶段",
  note: "备注"
};

export function ProjectView({
  project,
  settings,
  sizeItems
}: {
  project: Project;
  settings: Settings;
  sizeItems: SizeLibraryItem[];
}) {
  const queryClient = useQueryClient();
  const [projectForm, setProjectForm] = useState({ name: project.name, phase: project.phase, note: project.note });
  const [allowArchivedEdit, setAllowArchivedEdit] = useState(false);
  const [itemForm, setItemForm] = useState<Partial<DeviceItem>>(blankItem);
  const [customInch, setCustomInch] = useState("");
  const [customScreenType, setCustomScreenType] = useState("");
  const [customDeviceMode, setCustomDeviceMode] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [isItemFormOpen, setIsItemFormOpen] = useState(false);
  const itemFormRef = useRef<HTMLElement | null>(null);
  const baselineProject = useMemo(() => ({
    name: project.name,
    phase: project.phase,
    note: project.note
  }), [project.name, project.phase, project.note]);
  const changedProjectFields = (Object.keys(projectFieldLabels) as Array<keyof typeof projectFieldLabels>)
    .filter((field) => projectForm[field] !== baselineProject[field]);
  const hasProjectChanges = changedProjectFields.length > 0;
  const activeItems = project.items.filter((item) => !item.deleted);
  const total = activeItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const draft = useDraft(`project-item-${project.id}`, itemForm, Boolean(project.id));

  const saveProject = useMutation({
    mutationFn: () => api.updateProject(project.id, { ...projectForm, allowArchivedEdit }),
    onSuccess: (updatedProject) => {
      setProjectForm({ name: updatedProject.name, phase: updatedProject.phase, note: updatedProject.note });
      queryClient.invalidateQueries({ queryKey: ["app-state"] });
    }
  });
  const archiveProject = useMutation({
    mutationFn: () => api.archiveProject(project.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const saveItem = useMutation({
    mutationFn: () => editingItemId
      ? api.updateItem(project.id, editingItemId, { ...itemForm, allowArchivedEdit })
      : api.createItem(project.id, { ...itemForm, allowArchivedEdit }),
    onSuccess: async () => {
      setItemForm(blankItem);
      setCustomInch("");
      setCustomScreenType("");
      setCustomDeviceMode("");
      setEditingItemId(null);
      await draft.clearDraft();
      queryClient.invalidateQueries({ queryKey: ["app-state"] });
    }
  });

  const inchOptions = useMemo(() => Array.from(new Set(sizeItems.map((item) => item.inch))).filter(Boolean), [sizeItems]);

  function applySize(next: Partial<DeviceItem>, preferFirstByInch = false) {
    const matched = preferFirstByInch
      ? sizeItems.find((item) => item.inch === next.inch) || sizeItems.find((item) => item.inch === next.inch && item.screenType === next.screenType)
      : sizeItems.find((item) => item.inch === next.inch && item.screenType === next.screenType);
    if (!matched) return next;
    return {
      ...next,
      screenType: matched.screenType,
      dimensions: {
        outerWidth: matched.outerWidth,
        outerHeight: matched.outerHeight,
        displayWidth: matched.displayWidth,
        displayHeight: matched.displayHeight,
        customized: false
      }
    };
  }

  function updateItemForm(next: Partial<DeviceItem>) {
    setItemForm(applySize({ ...itemForm, ...next }, Object.prototype.hasOwnProperty.call(next, "inch")));
  }

  function copyItemToForm(item: DeviceItem) {
    setEditingItemId(null);
    setIsItemFormOpen(true);
    setItemForm(itemToForm(item));
    setCustomInch("");
    setCustomScreenType("");
    setCustomDeviceMode("");
    window.setTimeout(() => itemFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function editItem(item: DeviceItem) {
    setEditingItemId(item.id);
    setIsItemFormOpen(true);
    setItemForm(itemToForm(item));
    setCustomInch("");
    setCustomScreenType("");
    setCustomDeviceMode("");
    window.setTimeout(() => itemFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  function cancelItemEdit() {
    setEditingItemId(null);
    setItemForm(blankItem);
    setCustomInch("");
    setCustomScreenType("");
    setCustomDeviceMode("");
  }

  function openNewItemForm() {
    setEditingItemId(null);
    setIsItemFormOpen(true);
    window.setTimeout(() => itemFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  async function restoreDraft() {
    const restored = await draft.restoreDraft();
    if (restored) setItemForm(restored);
  }

  const isArchivedLocked = project.archived && !allowArchivedEdit;

  function changedClass(field: keyof typeof projectFieldLabels) {
    return changedProjectFields.includes(field) ? "field-changed" : "";
  }

  function saveProjectWithConfirm() {
    if (!hasProjectChanges) {
      window.alert("项目信息没有新的修改，不需要重复保存。");
      return;
    }
    const summary = changedProjectFields.map((field) => {
      const beforeValue = baselineProject[field] || "空";
      const afterValue = projectForm[field] || "空";
      return `${projectFieldLabels[field]}：${beforeValue} -> ${afterValue}`;
    }).join("\n");
    if (window.confirm(`确认保存以下修改？\n\n${summary}`)) {
      saveProject.mutate();
    }
  }

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!hasProjectChanges) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasProjectChanges]);

  useEffect(() => {
    setProjectForm({ name: project.name, phase: project.phase, note: project.note });
    setAllowArchivedEdit(false);
    setEditingItemId(null);
    setIsItemFormOpen(false);
  }, [project.id, project.name, project.phase, project.note]);

  return (
    <div className="view-shell">
      <div className="view-header">
        <div>
          <h1>{project.name}</h1>
          <p>{project.phase} · 共 {total} 台一体机{project.archived ? " · 已归档" : ""}</p>
        </div>
        <div className="action-row">
          <a className="secondary-button" href={exportUrl(`/api/export/project/${project.id}.csv`)}>导出当前项目</a>
          {!project.archived && <button className="danger-button" onClick={() => confirm("归档后默认锁定，确认归档？") && archiveProject.mutate()}>归档项目</button>}
          {project.archived && (
            <button className="secondary-button" onClick={() => confirm("确认进入归档编辑模式？") && setAllowArchivedEdit(true)}>
              编辑归档内容
            </button>
          )}
        </div>
      </div>

      {draft.hasRestorableDraft && (
        <div className="draft-banner">
          检测到未完成草稿。
          <button onClick={restoreDraft}>恢复草稿</button>
          <button onClick={draft.clearDraft}>忽略</button>
        </div>
      )}

      <section className="panel">
        <div className="section-title">
          <h2>项目信息</h2>
          {project.archived && <span className="lock-badge">归档锁定</span>}
        </div>
        {hasProjectChanges && (
          <div className="change-summary">
            <strong>有未保存修改</strong>
            <span>已修改：{changedProjectFields.map((field) => projectFieldLabels[field]).join("、")}</span>
          </div>
        )}
        <div className="form-grid">
          <label className={changedClass("name")}>项目名称<input disabled={isArchivedLocked} value={projectForm.name} onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })} />
            {changedProjectFields.includes("name") && <small>已修改，保存前会确认。</small>}
          </label>
          <label className={changedClass("phase")}>阶段<select disabled={isArchivedLocked} value={projectForm.phase} onChange={(event) => setProjectForm({ ...projectForm, phase: event.target.value })}>
            {settings.projectPhases.map((phase) => <option key={phase}>{phase}</option>)}
          </select>
            {changedProjectFields.includes("phase") && <small>已修改，保存前会确认。</small>}
          </label>
          <label className={`wide ${changedClass("note")}`}>备注<textarea disabled={isArchivedLocked} value={projectForm.note} onChange={(event) => setProjectForm({ ...projectForm, note: event.target.value })} />
            {changedProjectFields.includes("note") && <small>已修改，保存前会确认。</small>}
          </label>
        </div>
        <button className="primary-button" disabled={saveProject.isPending || isArchivedLocked || !projectForm.name.trim() || !hasProjectChanges} onClick={saveProjectWithConfirm}>
          {saveProject.isPending ? "保存中..." : hasProjectChanges ? `确认保存 ${changedProjectFields.length} 项修改` : "无修改可保存"}
        </button>
        {saveProject.error && <div className="inline-error">{saveProject.error.message}</div>}
      </section>

      <section className="panel entry-panel" ref={itemFormRef}>
        <div className="section-title">
          <div>
            <h2>{editingItemId ? "修改一体机条目" : "一体机配置录入"}</h2>
            <p className="section-help">
              {!isItemFormOpen
                ? "录入区已收起，先查看下方已保存条目；需要新增配置时再展开。"
                : editingItemId
                ? "正在修改下方卡片中的一条配置。保存后会更新原卡片，取消后回到新增录入。"
                : "每张卡片代表一种设备配置。可从下方卡片复制到这里，微调后再保存成新的配置。"}
            </p>
          </div>
          <button className="secondary-button" onClick={() => isItemFormOpen ? setIsItemFormOpen(false) : openNewItemForm()}>
            {isItemFormOpen ? "收起录入区" : "展开录入区"}
          </button>
        </div>
        {isItemFormOpen ? (
          <>
            {editingItemId && (
              <div className="edit-mode-banner">
                当前为详情修改模式，保存会覆盖这张卡片的文字参数，附件仍在原条目中保留。
              </div>
            )}
            <ItemForm
              value={itemForm}
              settings={settings}
              inchOptions={inchOptions}
              customInch={customInch}
              setCustomInch={setCustomInch}
              customScreenType={customScreenType}
              setCustomScreenType={setCustomScreenType}
              customDeviceMode={customDeviceMode}
              setCustomDeviceMode={setCustomDeviceMode}
              disabled={isArchivedLocked}
              onChange={updateItemForm}
            />
            <div className="action-row">
              <button className="primary-button" disabled={saveItem.isPending || isArchivedLocked || !itemForm.inch || !itemForm.screenType} onClick={() => saveItem.mutate()}>
                {saveItem.isPending ? "保存中..." : editingItemId ? "保存修改" : "保存一体机条目"}
              </button>
              {editingItemId && <button className="secondary-button" disabled={saveItem.isPending} onClick={cancelItemEdit}>取消修改</button>}
            </div>
            {saveItem.error && <div className="inline-error">{saveItem.error.message}</div>}
          </>
        ) : (
          <div className="collapsed-entry-summary">
            <span>当前项目已保存 {activeItems.length} 种配置，共 {total} 台一体机。</span>
            <button className="secondary-button" onClick={openNewItemForm}>新增一体机配置</button>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>一体机条目</h2>
        {activeItems.length ? (
          <div className="item-grid">
            {activeItems.map((item) => <ItemCard key={item.id} project={project} item={item} onEdit={editItem} onCopyToForm={copyItemToForm} />)}
          </div>
        ) : (
          <EmptyState title="暂无一体机条目" description="先录入寸数、屏幕类型和数量，统计图会自动更新。" />
        )}
      </section>
    </div>
  );
}

function ItemForm({
  value,
  settings,
  inchOptions,
  customInch,
  setCustomInch,
  customScreenType,
  setCustomScreenType,
  customDeviceMode,
  setCustomDeviceMode,
  disabled,
  onChange
}: {
  value: Partial<DeviceItem>;
  settings: Settings;
  inchOptions: string[];
  customInch: string;
  setCustomInch: (value: string) => void;
  customScreenType: string;
  setCustomScreenType: (value: string) => void;
  customDeviceMode: string;
  setCustomDeviceMode: (value: string) => void;
  disabled: boolean;
  onChange: (value: Partial<DeviceItem>) => void;
}) {
  const dimensions = value.dimensions || blankDimensions;
  const inchSelectValue = value.inch
    ? inchOptions.includes(value.inch)
      ? value.inch
      : "自定义"
    : customInch
      ? "自定义"
      : "";
  const screenTypeOptions = [...settings.screenTypes, "自定义"];
  const deviceModeOptions = value.screenType === "常规屏"
    ? ["触摸一体机", "显示一体机", "其他"]
    : Array.from(new Set([...settings.deviceModes, "其他"]));
  const deviceModeSelectValue = value.deviceMode
    ? deviceModeOptions.includes(value.deviceMode)
      ? value.deviceMode
      : "其他"
    : customDeviceMode
      ? "其他"
      : "";
  const showCustomDeviceMode = deviceModeSelectValue === "其他";

  function changeDimension(key: keyof typeof blankDimensions, raw: string) {
    onChange({
      dimensions: {
        ...dimensions,
        [key]: Number(raw),
        customized: true
      }
    });
  }

  return (
    <div className="form-stack">
      <div className="form-grid">
        <label>寸数<select disabled={disabled} value={inchSelectValue} onChange={(event) => {
          if (event.target.value === "自定义") {
            setCustomInch(value.inch && !inchOptions.includes(value.inch) ? value.inch : " ");
            onChange({ inch: "" });
          } else {
            setCustomInch("");
            onChange({ inch: event.target.value });
          }
        }}>
          <option value="">请选择</option>
          {inchOptions.map((inch) => <option key={inch}>{inch}</option>)}
          <option value="自定义">自定义</option>
        </select></label>
        {inchSelectValue === "自定义" && (
          <label>自定义寸数
            <span className="inline-control">
              <input disabled={disabled} value={customInch === " " ? "" : customInch} onChange={(event) => setCustomInch(event.target.value)} />
              <button type="button" disabled={disabled || !customInch.trim()} onClick={() => onChange({ inch: customInch.trim() })}>完成</button>
            </span>
          </label>
        )}
        <label>屏幕类型<select disabled={disabled} value={screenTypeOptions.includes(value.screenType || "") ? value.screenType : "自定义"} onChange={(event) => onChange({ screenType: event.target.value === "自定义" ? "" : event.target.value })}>
          <option value="">请选择</option>
          {screenTypeOptions.map((type) => <option key={type}>{type}</option>)}
        </select></label>
        {!settings.screenTypes.includes(value.screenType || "") && (
          <label>自定义屏幕类型
            <span className="inline-control">
              <input disabled={disabled} value={customScreenType} onChange={(event) => setCustomScreenType(event.target.value)} />
              <button type="button" disabled={disabled || !customScreenType.trim()} onClick={() => onChange({ screenType: customScreenType.trim() })}>完成</button>
            </span>
          </label>
        )}
        <label>数量<input disabled={disabled} type="number" min={1} value={value.quantity || 1} onChange={(event) => onChange({ quantity: Number(event.target.value) })} /></label>
        <label>设备方式<select disabled={disabled} value={deviceModeSelectValue} onChange={(event) => {
          if (event.target.value === "其他") {
            setCustomDeviceMode(value.deviceMode && !deviceModeOptions.includes(value.deviceMode) ? value.deviceMode : " ");
            onChange({ deviceMode: "" });
          } else {
            setCustomDeviceMode("");
            onChange({ deviceMode: event.target.value });
          }
        }}>
          <option value="">请选择</option>
          {deviceModeOptions.map((mode) => <option key={mode}>{mode}</option>)}
        </select></label>
        {showCustomDeviceMode && (
          <label>其他设备方式
            <span className="inline-control">
              <input disabled={disabled} value={customDeviceMode === " " ? "" : customDeviceMode} onChange={(event) => setCustomDeviceMode(event.target.value)} />
              <button type="button" disabled={disabled || !customDeviceMode.trim()} onClick={() => onChange({ deviceMode: customDeviceMode.trim() })}>完成</button>
            </span>
          </label>
        )}
        <label>用途/交互形式<input disabled={disabled} value={value.interactionPurpose || ""} onChange={(event) => onChange({ interactionPurpose: event.target.value })} /></label>
        <label>安装方式<select disabled={disabled} value={value.installation || ""} onChange={(event) => onChange({ installation: event.target.value })}>
          <option value="">请选择</option>
          {settings.installations.map((installation) => <option key={installation}>{installation}</option>)}
        </select></label>
      </div>

      <div className="form-grid">
        <label>外形长<input disabled={disabled} type="number" value={dimensions.outerWidth} onChange={(event) => changeDimension("outerWidth", event.target.value)} /></label>
        <label>外形宽<input disabled={disabled} type="number" value={dimensions.outerHeight} onChange={(event) => changeDimension("outerHeight", event.target.value)} /></label>
        <label>显示区域长<input disabled={disabled} type="number" value={dimensions.displayWidth} onChange={(event) => changeDimension("displayWidth", event.target.value)} /></label>
        <label>显示区域宽<input disabled={disabled} type="number" value={dimensions.displayHeight} onChange={(event) => changeDimension("displayHeight", event.target.value)} /></label>
      </div>
      {dimensions.customized && <div className="inline-note">已使用自定义尺寸参数</div>}

      <div className="form-grid">
        <label>供应商<input disabled={disabled} value={value.supplier || ""} onChange={(event) => onChange({ supplier: event.target.value })} /></label>
        <label>型号<input disabled={disabled} value={value.model || ""} onChange={(event) => onChange({ model: event.target.value })} /></label>
        <label className="wide">材质和色板信息<textarea disabled={disabled} value={value.materialAndPalette || ""} onChange={(event) => onChange({ materialAndPalette: event.target.value })} /></label>
        <label className="wide">其他补充信息<textarea disabled={disabled} value={value.extraNote || ""} onChange={(event) => onChange({ extraNote: event.target.value })} /></label>
      </div>
    </div>
  );
}

function ItemCard({
  project,
  item,
  onEdit,
  onCopyToForm
}: {
  project: Project;
  item: DeviceItem;
  onEdit: (item: DeviceItem) => void;
  onCopyToForm: (item: DeviceItem) => void;
}) {
  const queryClient = useQueryClient();
  const [openAttachmentMenu, setOpenAttachmentMenu] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: () => api.deleteItem(project.id, item.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const upload = useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: "render" | "orthographic" }) => api.uploadAttachment(project.id, item.id, kind, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const deleteAttachment = useMutation({
    mutationFn: (attachmentId: string) => api.deleteAttachment(project.id, item.id, attachmentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const revealAttachment = useMutation({
    mutationFn: (attachmentId: string) => api.revealAttachment(project.id, item.id, attachmentId)
  });

  function openMenu(event: MouseEvent, attachmentId: string) {
    event.preventDefault();
    event.stopPropagation();
    setOpenAttachmentMenu((current) => current === attachmentId ? null : attachmentId);
  }

  useEffect(() => {
    if (!openAttachmentMenu) return;
    const closeMenu = () => setOpenAttachmentMenu(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, [openAttachmentMenu]);

  function isPreviewImage(file: AttachmentFile) {
    return /\.(apng|avif|gif|jpe?g|png|webp|bmp)$/i.test(file.fileName) || /\.(apng|avif|gif|jpe?g|png|webp|bmp)$/i.test(file.url);
  }

  function renderAttachmentMenu(file: AttachmentFile) {
    const isOpen = openAttachmentMenu === file.id;
    return (
      <div className="attachment-menu-wrap" onClick={(event) => event.stopPropagation()}>
        <button className="attachment-menu-button" type="button" onClick={(event) => openMenu(event, file.id)} aria-label={`管理 ${file.fileName}`}>...</button>
        {isOpen && (
          <div className="attachment-menu">
            <a href={file.url} target="_blank" onClick={() => setOpenAttachmentMenu(null)}>查看原图</a>
            <button type="button" disabled={revealAttachment.isPending} onClick={() => {
              setOpenAttachmentMenu(null);
              revealAttachment.mutate(file.id);
            }}>打开文件位置</button>
            <button type="button" className="danger-menu-item" disabled={deleteAttachment.isPending} onClick={() => {
              if (confirm(`确认删除附件？\n${file.fileName}`)) {
                setOpenAttachmentMenu(null);
                deleteAttachment.mutate(file.id);
              }
            }}>删除附件</button>
          </div>
        )}
      </div>
    );
  }

  function renderAttachmentThumb(file: AttachmentFile, label: string) {
    return (
      <div key={file.id} className="render-thumb" onContextMenu={(event) => openMenu(event, file.id)}>
        <a href={file.url} target="_blank" title={file.fileName}>
          {isPreviewImage(file) ? (
            <img src={file.url} alt={file.fileName} loading="lazy" />
          ) : (
            <div className="file-preview">
              <strong>{label}</strong>
              <span>{pathExtension(file.fileName)}</span>
            </div>
          )}
          <span className="thumb-caption">{label}：{file.fileName}</span>
        </a>
        {renderAttachmentMenu(file)}
      </div>
    );
  }

  return (
    <article className="item-card">
      <div className="item-card-header">
        <div>
          <h3>{item.inch} / {item.screenType}</h3>
          <p>{item.deviceMode || "未填写设备方式"} · {item.installation || "未填写安装方式"}</p>
        </div>
        <strong>x {item.quantity}</strong>
      </div>
      <dl>
        <div><dt>供应商</dt><dd>{item.supplier || "-"}</dd></div>
        <div><dt>型号</dt><dd>{item.model || "-"}</dd></div>
        <div><dt>外形</dt><dd>{item.dimensions.outerWidth} x {item.dimensions.outerHeight}</dd></div>
        <div><dt>显示区</dt><dd>{item.dimensions.displayWidth} x {item.dimensions.displayHeight}</dd></div>
      </dl>
      {item.materialAndPalette && <p className="item-note">{item.materialAndPalette}</p>}
      {item.attachments.renders.length > 0 && (
        <div className="render-gallery">
          {item.attachments.renders.map((file) => renderAttachmentThumb(file, "效果图"))}
        </div>
      )}
      {item.attachments.orthographic && (
        <div className="render-gallery">
          {renderAttachmentThumb(item.attachments.orthographic, "三视图")}
        </div>
      )}
      <div className="card-actions">
        <label className="file-button">上传效果图<input type="file" accept="image/*" multiple onChange={(event) => Array.from(event.target.files || []).forEach((file) => upload.mutate({ file, kind: "render" }))} /></label>
        <label className="file-button">上传/替换三视图<input type="file" accept="image/*,.pdf" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file && confirm("三视图仅保留一张，确认上传或替换？")) upload.mutate({ file, kind: "orthographic" });
        }} /></label>
        <button onClick={() => onEdit(item)}>查看/修改详情</button>
        <button onClick={() => onCopyToForm(item)}>复制到上方表单</button>
        <button className="danger-button" disabled={remove.isPending} onClick={() => confirm("删除后进入回收区，不参与默认统计。确认删除？") && remove.mutate()}>删除</button>
      </div>
      {upload.error && <div className="inline-error">{upload.error.message}</div>}
      {deleteAttachment.error && <div className="inline-error">{deleteAttachment.error.message}</div>}
      {revealAttachment.error && <div className="inline-error">{revealAttachment.error.message}</div>}
    </article>
  );
}

function pathExtension(fileName: string) {
  const extension = fileName.split(".").pop();
  return extension ? extension.toUpperCase() : "FILE";
}
