import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Settings, SizeLibraryItem } from "../types/domain";
import { useSyncedForm } from "../hooks/useSyncedForm";
import { SyncStatus } from "./SyncStatus";
import { useDraft } from "../hooks/useDraft";
import { api, exportUrl } from "../utils/api";

export function SettingsView({ settings, sizeItems, sizeVersion }: { settings: Settings; sizeItems: SizeLibraryItem[]; sizeVersion: number }) {
  const queryClient = useQueryClient();
  const invalidate = () => { void queryClient.invalidateQueries({ queryKey: ["app-state"] }); };
  const settingsSync = useSyncedForm({
    value: settings, version: settings.version, enabled: true,
    save: async (value, version) => (await api.updateSettings({ ...value, version })).version,
    onSaved: () => { invalidate(); void settingsDraft.clearDraft(); }
  });
  const settingsDraft = useDraft("settings-draft", { value: settingsSync.value, version: settingsSync.session.getVersion() }, settingsSync.dirty);
  const form = settingsSync.value;
  const setForm = settingsSync.setValue;
  const [importFile, setImportFile] = useState<File | null>(null);
  const [fullPackageFile, setFullPackageFile] = useState<File | null>(null);
  const sizesSync = useSyncedForm({
    value: sizeItems, version: sizeVersion, enabled: true,
    isValid: (items) => items.every((item) => Boolean(item.inch.trim() && item.screenType.trim())),
    save: async (items, version) => (await api.updateSizeLibraryItems(items, version)).version,
    onSaved: () => { invalidate(); void sizesDraft.clearDraft(); }
  });
  const sizesDraft = useDraft("size-library-draft", { value: sizesSync.value, version: sizesSync.session.getVersion() }, sizesSync.dirty);
  const editableSizes = sizesSync.value;
  const setEditableSizes = sizesSync.setValue;
  const save = { isPending: settingsSync.saving, error: settingsSync.error ? new Error(settingsSync.error) : null,
    isSuccess: settingsSync.status === "saved", mutate: (_value: Settings) => { void settingsSync.flush().catch(() => undefined); } };
  const importSize = useMutation({
    mutationFn: (file: File) => api.importSizeLibrary(file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });
  const saveSizes = { isPending: sizesSync.saving, error: sizesSync.error ? new Error(sizesSync.error) : null,
    data: undefined as { saved: number } | undefined, mutate: (_items: SizeLibraryItem[]) => { void sizesSync.flush().catch(() => undefined); } };
  const testAi = useMutation({
    mutationFn: api.testAi
  });
  const importFullPackage = useMutation({
    mutationFn: (file: File) => api.importFullPackage(file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-state"] })
  });

  const listValue = (items: string[]) => items.join("\n");
  const parseList = (value: string) => value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);

  function updateSize(index: number, patch: Partial<SizeLibraryItem>) {
    setEditableSizes(editableSizes.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  return (
    <div className="view-shell settings-view">
      <div className="view-header">
        <div>
          <h1>设置</h1>
          <p>维护常用参数、尺寸库、导出和数据保护。</p>
        </div>
        <button className="primary-button" disabled={save.isPending} onClick={() => save.mutate(form)}>
          {save.isPending ? "保存中..." : "保存设置"}
        </button>
      </div>

      <SyncStatus status={settingsSync.status} error={settingsSync.error} value={{ ...form, aiRecognition: { ...form.aiRecognition, apiKey: "（已隐藏）" } }} onRetry={() => save.mutate(form)} onReload={() => { if (confirm("确认载入主机设置并替换本机输入？")) settingsSync.session.reload(settings, settings.version); }} />
      {settingsDraft.hasRestorableDraft && <div className="draft-banner">检测到设置草稿。<button onClick={async () => { const draft = await settingsDraft.restoreDraft(); if (draft) { settingsSync.session.reload(settings, draft.version); settingsSync.setValue(draft.value); } }}>保留并查看草稿</button><button onClick={settingsDraft.clearDraft}>忽略</button></div>}
      {save.isSuccess && <div className="inline-success">设置已保存</div>}

      <section className="settings-section">
        <h2>数据与备份</h2>
        <label>数据目录<input value={form.dataDirectory} readOnly /></label>
        <label>附件目录<input value={form.attachmentDirectory} readOnly /></label>
        <label>自动保存间隔（秒）
          <input type="number" min={1} value={form.autoSave.intervalSeconds}
            onChange={(event) => setForm({ ...form, autoSave: { ...form.autoSave, intervalSeconds: Number(event.target.value) } })} />
        </label>
        <label>保留备份数量
          <input type="number" min={1} value={form.backup.keepLatest}
            onChange={(event) => setForm({ ...form, backup: { ...form.backup, keepLatest: Number(event.target.value) } })} />
        </label>
        <label className="check-row">
          <input type="checkbox" checked={form.deleteProtection.softDelete}
            onChange={(event) => setForm({ ...form, deleteProtection: { ...form.deleteProtection, softDelete: event.target.checked } })} />
          开启删除保护（软删除）
        </label>
      </section>

      <section className="settings-section">
        <h2>AI 表格识别（DeepSeek）</h2>
        <label className="check-row">
          <input type="checkbox" checked={form.aiRecognition.enabled}
            onChange={(event) => setForm({ ...form, aiRecognition: { ...form.aiRecognition, enabled: event.target.checked } })} />
          本地规则识别失败时启用 AI 辅助识别
        </label>
        <label>API URL
          <input value={form.aiRecognition.apiUrl}
            onChange={(event) => setForm({ ...form, aiRecognition: { ...form.aiRecognition, apiUrl: event.target.value } })} />
        </label>
        <label>模型
          <input value={form.aiRecognition.model}
            onChange={(event) => setForm({ ...form, aiRecognition: { ...form.aiRecognition, model: event.target.value } })} />
        </label>
        <label>API Key
          <input type="password" value={form.aiRecognition.apiKey}
            onChange={(event) => setForm({ ...form, aiRecognition: { ...form.aiRecognition, apiKey: event.target.value } })} />
        </label>
        <button disabled={testAi.isPending} onClick={() => testAi.mutate()}>
          {testAi.isPending ? "测试中..." : "测试 AI 连接"}
        </button>
        {testAi.data && <div className="inline-success">{testAi.data.message}</div>}
        {testAi.error && <div className="inline-error">{testAi.error.message}</div>}
        <div className="inline-note">API Key 保存在主机设置中，仅在启用 AI 并导入表格或测试连接时使用。</div>
      </section>

      <section className="settings-section option-grid">
        <h2>常用选项</h2>
        <label>项目阶段<textarea value={listValue(form.projectPhases)}
          onChange={(event) => setForm({ ...form, projectPhases: parseList(event.target.value) })} /></label>
        <label>屏幕类型<textarea value={listValue(form.screenTypes)}
          onChange={(event) => setForm({ ...form, screenTypes: parseList(event.target.value) })} /></label>
        <label>设备方式<textarea value={listValue(form.deviceModes)}
          onChange={(event) => setForm({ ...form, deviceModes: parseList(event.target.value) })} /></label>
        <label>安装方式<textarea value={listValue(form.installations)}
          onChange={(event) => setForm({ ...form, installations: parseList(event.target.value) })} /></label>
      </section>

      <section className="settings-section">
        <h2>尺寸库</h2>
        <div className="help-card">
          <strong>推荐设备清单表头写法</strong>
          <p>第一行建议包含：序号、产品名称、实际物理屏幕显示尺寸、加边框总尺寸、屏幕厚度（mm）含挂件。</p>
          <p>第二行如有分组表头，可在产品名称下写“电容触摸一体机尺寸”，在下一列写“型号”。</p>
          <p>识别规则：产品名称提取寸数和屏幕类型；实际物理屏幕显示尺寸作为显示区域长宽；加边框总尺寸作为外形长宽。</p>
          <p>示例：产品名称“15.6寸电容触摸屏一体机”，显示尺寸“342.16mm×191.59mm”，总尺寸“376.40mm×236.40mm”。</p>
        </div>
        <div className="file-row">
          <input type="file" accept=".csv,.xlsx,.xls" onChange={(event) => setImportFile(event.target.files?.[0] || null)} />
          <button disabled={!importFile || importSize.isPending} onClick={() => importFile && importSize.mutate(importFile)}>
            {importSize.isPending ? "导入中..." : "导入尺寸清单"}
          </button>
        </div>
        {importSize.error && <div className="inline-error">{importSize.error.message}</div>}
        {importSize.data && (
          <div className="import-summary">
            <div className={importSize.data.imported ? "inline-success" : "inline-error"}>
              已导入 {importSize.data.imported} 条尺寸数据 · 识别方式：{importSize.data.mode} · 扫描 {importSize.data.rowsScanned} 行
            </div>
            {importSize.data.diagnostics.length > 0 && (
              <ul>
                {importSize.data.diagnostics.map((message) => <li key={message}>{message}</li>)}
              </ul>
            )}
            {importSize.data.preview.length > 0 && (
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>寸数</th>
                    <th>屏幕类型</th>
                    <th>外形长</th>
                    <th>外形宽</th>
                    <th>显示区长</th>
                    <th>显示区宽</th>
                  </tr>
                </thead>
                <tbody>
                  {importSize.data.preview.map((item, index) => (
                    <tr key={`${item.inch}-${item.screenType}-${index}`}>
                      <td>{item.inch}</td>
                      <td>{item.screenType}</td>
                      <td>{item.outerWidth}</td>
                      <td>{item.outerHeight}</td>
                      <td>{item.displayWidth}</td>
                      <td>{item.displayHeight}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        <SyncStatus status={sizesSync.status} error={sizesSync.error} value={editableSizes} onRetry={() => saveSizes.mutate(editableSizes)} onReload={() => { if (confirm("确认载入主机尺寸库并替换本机输入？")) sizesSync.session.reload(sizeItems, sizeVersion); }} />
        {sizesDraft.hasRestorableDraft && <div className="draft-banner">检测到尺寸库草稿。<button onClick={async () => { const draft = await sizesDraft.restoreDraft(); if (draft) { sizesSync.session.reload(sizeItems, draft.version); sizesSync.setValue(draft.value); } }}>恢复草稿</button><button onClick={sizesDraft.clearDraft}>忽略</button></div>}
        <div className="size-editor-header">
          <h3>尺寸库编辑</h3>
          <div className="action-row">
            <button onClick={() => setEditableSizes([...editableSizes, {
              id: `local-${Date.now()}`,
              inch: "",
              screenType: "常规屏",
              outerWidth: 0,
              outerHeight: 0,
              displayWidth: 0,
              displayHeight: 0
            }])}>新增尺寸</button>
            <button disabled={saveSizes.isPending} onClick={() => saveSizes.mutate(editableSizes)}>
              {saveSizes.isPending ? "保存中..." : "保存尺寸库"}
            </button>
          </div>
        </div>
        {saveSizes.data && <div className="inline-success">已保存 {saveSizes.data.saved} 条尺寸数据</div>}
        {saveSizes.error && <div className="inline-error">{saveSizes.error.message}</div>}
        <div className="size-editor-table">
          <table className="preview-table">
            <thead>
              <tr>
                <th>寸数</th>
                <th>屏幕类型</th>
                <th>外形长</th>
                <th>外形宽</th>
                <th>显示区长</th>
                <th>显示区宽</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {editableSizes.length ? editableSizes.map((item, index) => (
                <tr key={item.id || index}>
                  <td><input value={item.inch} onChange={(event) => updateSize(index, { inch: event.target.value })} /></td>
                  <td><input value={item.screenType} onChange={(event) => updateSize(index, { screenType: event.target.value })} /></td>
                  <td><input type="number" value={item.outerWidth} onChange={(event) => updateSize(index, { outerWidth: Number(event.target.value) })} /></td>
                  <td><input type="number" value={item.outerHeight} onChange={(event) => updateSize(index, { outerHeight: Number(event.target.value) })} /></td>
                  <td><input type="number" value={item.displayWidth} onChange={(event) => updateSize(index, { displayWidth: Number(event.target.value) })} /></td>
                  <td><input type="number" value={item.displayHeight} onChange={(event) => updateSize(index, { displayHeight: Number(event.target.value) })} /></td>
                  <td><button className="danger-button" onClick={() => confirm("确认从尺寸库删除这一条？") && setEditableSizes(editableSizes.filter((_, itemIndex) => itemIndex !== index))}>删除</button></td>
                </tr>
              )) : (
                <tr><td colSpan={7}>暂无尺寸数据。可导入清单或手动新增。</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="settings-section">
        <h2>导出</h2>
        <div className="help-card">
          <strong>完整数据包用于迁移和恢复</strong>
          <p>CSV 只适合人工查看和表格留档；完整数据包 ZIP 会包含项目数据库、尺寸库、设置和附件归档。</p>
          <p>新电脑部署后导入 ZIP，项目档案、可编辑条目、附件缩略图和统计图会自动恢复。</p>
        </div>
        <div className="export-row">
          <a href={exportUrl("/api/export/full.zip")}>导出完整数据包 ZIP</a>
        </div>
        <div className="file-row">
          <input type="file" accept=".zip" onChange={(event) => setFullPackageFile(event.target.files?.[0] || null)} />
          <button
            disabled={!fullPackageFile || importFullPackage.isPending}
            onClick={() => {
              if (!fullPackageFile) return;
              if (confirm("导入完整数据包会替换当前本机数据。系统会先自动备份当前数据，确认继续？")) {
                importFullPackage.mutate(fullPackageFile);
              }
            }}
          >
            {importFullPackage.isPending ? "导入中..." : "导入完整数据包"}
          </button>
        </div>
        {importFullPackage.data && (
          <div className="inline-success">
            导入完成：{importFullPackage.data.importedProjects} 个项目、{importFullPackage.data.importedItems} 条一体机配置、{importFullPackage.data.importedSizeItems} 条尺寸、{importFullPackage.data.importedAttachments} 个附件。
          </div>
        )}
        {importFullPackage.error && <div className="inline-error">{importFullPackage.error.message}</div>}
        <h3>CSV 表格导出</h3>
        <div className="export-row">
          <a href={exportUrl("/api/export/all.csv")}>导出全部项目明细 CSV</a>
          <a href={exportUrl("/api/export/by-inch.csv")}>导出寸数统计 CSV</a>
          <a href={exportUrl("/api/export/by-device-mode.csv")}>导出设备方式统计 CSV</a>
        </div>
      </section>
    </div>
  );
}
