export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">+</div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="error-state">
      <h3>服务器暂时离线或连接异常</h3>
      <p>请确认主机已开机、工作台服务及跨网络连接正常。恢复后点击重试。</p>
      <p>{error.message}</p>
      <button className="primary-button" onClick={onRetry}>重试</button>
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="skeleton-stack">
      <div />
      <div />
      <div />
    </div>
  );
}
