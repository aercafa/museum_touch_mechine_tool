export function SyncStatus({ status, error, value, onReload, onRetry }: {
  status: string;
  error: string | null;
  value: unknown;
  onReload: () => void;
  onRetry: () => void;
}) {
  return <div className={`sync-status sync-${status}`} role="status" aria-live="polite">
    {status === "saved" && "已与主机同步"}
    {status === "queued" && "有修改待同步"}
    {status === "saving" && "正在保存到主机…"}
    {(status === "error" || status === "conflict") && <>
      <span>{status === "conflict" ? "主机版本已变化，本机输入已保留。" : "尚未保存到主机，将自动重试。"} {error}</span>
      <details><summary>查看并保留本机输入</summary><textarea readOnly value={JSON.stringify(value, null, 2)} /></details>
      {status === "conflict" ? <button onClick={onReload}>载入主机版本</button> : <button onClick={onRetry}>立即重试</button>}
    </>}
  </div>;
}
