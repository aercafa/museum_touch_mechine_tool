# 本地部署、GitHub 上传与安全优化提案

## 目标

让“博物馆一体机统计工作台”更容易被找到、打开、备份和迭代，同时避免把本地项目数据、附件、API Key 等隐私内容上传到 GitHub。

## 本地入口方案

### 方案 A：短期推荐，桌面快捷方式

- 保持当前本地服务：`http://127.0.0.1:3100`
- 在桌面或开始菜单放一个启动脚本，例如 `启动一体机统计工作台.bat`
- 脚本自动进入项目目录、启动服务、打开浏览器
- 优点：实现快、风险低、最适合 MVP
- 缺点：仍然能看到命令行窗口，体验不像正式软件

建议脚本逻辑：

```bat
cd /d F:\博物馆一体机统计工作台
npm start
```

后续可升级为 PowerShell 启动器：后台启动服务、检测端口、自动打开浏览器。

### 方案 B：本地域名入口

可把入口从数字地址变成更好记的地址：

```text
http://museum-device.local:3100
```

实现方式是在 Windows hosts 文件加入：

```text
127.0.0.1 museum-device.local
```

优点：入口直观；缺点：需要管理员权限修改 hosts。MVP 阶段可以先不做，等稳定后再配置。

### 方案 C：桌面程序封装

后续推荐两条路线：

- Tauri：体积小、资源占用低，适合长期做成正式桌面程序。
- Electron：生态成熟，开发快，但安装包和内存占用更大。

当前项目是 React + Node Express，本地服务架构已经适合封装。建议 MVP 稳定后再做桌面封装，避免现在把问题复杂化。

## 打包建议

短期先做“生产版本地包”：

```bash
npm install
npm run build
npm start
```

后续增加：

- `scripts/start-local.ps1`：一键启动并打开浏览器
- `scripts/backup-now.mjs`：手动备份数据
- `scripts/health-check.mjs`：检查端口、数据目录、附件目录
- Windows 快捷方式：指向启动脚本

## GitHub 上传策略

不要上传以下内容：

- `data/*.json`：真实项目数据、设置、API Key
- `attachments/`：效果图、三视图等项目资料
- `backups/`：历史数据库备份
- `node_modules/`
- `dist/`

当前 `.gitignore` 已覆盖这些内容。

建议上传：

- 源码：`app/`
- 文档：`README.md`、`docs/`
- 脚本：`scripts/`
- 配置：`package.json`、`package-lock.json`、`tsconfig.server.json`

建议补充示例文件：

- `data/database.example.json`
- `data/settings.example.json`
- `data/size-library.example.json`

这样 GitHub 上能说明结构，但不会泄露真实项目。

## GitHub 授权方式

不建议，也不需要提供 cookies。Cookies 权限过大、难以限定范围，泄露后风险很高。

推荐方式：

1. 安装 GitHub 插件并通过官方 OAuth 授权。
2. 安装 GitHub CLI：`gh auth login`。
3. 使用 GitHub Personal Access Token，仅授予 repo 相关权限。

上传前建议仓库设为 Private，至少在内部测试阶段保持私有。

## 资源优化

当前缩略图仍直接加载原图，只是用 CSS 缩小显示。后续建议：

- 上传时生成真正的缩略图，例如 `thumb_*.webp`
- 缩略图使用 16:9 WebP，原图保留归档
- 限制单文件大小，例如 20MB
- 附件列表懒加载，避免项目附件多时页面卡顿
- 图表页按需加载，当前已经通过 Vite 分包看到 charts 单独 chunk
- 大量项目后增加分页或搜索筛选

## 安全优化

短期应优先做：

- 服务只监听 `127.0.0.1`，不暴露到局域网。
- 移除或限制全开放 CORS，只允许本地同源访问。
- 上传接口增加文件类型白名单和大小限制。
- 附件删除、打开位置继续限制在 `attachments/` 内。
- DeepSeek API Key 保留在本地设置文件，禁止进入 Git。
- 备份保留数量生效，避免无限增长。

中期建议：

- 设置页增加“数据目录位置”显示和健康检查。
- 导出时明确提示 CSV 是否包含项目备注、供应商、型号等敏感字段。
- 增加“打包前检查”：发现真实数据未被忽略时阻止上传。

## 推荐路线

第一阶段：

- 保持浏览器运行。
- 加一键启动脚本和桌面快捷方式。
- 初始化 Git 仓库并上传 Private GitHub 仓库。
- 补充示例数据文件。

第二阶段：

- 生成真实缩略图。
- 强化上传安全和 CORS。
- 增加本地健康检查。

第三阶段：

- 评估 Tauri 桌面封装。
- 可选增加自动更新和本地 SQLite。
