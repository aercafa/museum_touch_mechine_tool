# 博物馆一体机统计工作台

本项目是本地运行的 MVP 工作台，用于统计博物馆项目中的一体机设备信息。

## 项目接续

先读 [HANDOFF.md](HANDOFF.md)：包含 2026-12-01 核对的前端、后端、JSON 数据存储、部署与迁移方案、数据快照及历史文档和实现之间的差异。

## Docker 与跨网络共享

一台 Windows/Mac 主机保存数据，其他电脑通过同一个地址访问。详见 [Docker 部署说明](docs/docker-deployment.md) 和 [方案决策记录](docs/shared-host-design.md)。

```bash
git clone --branch codex/docker-shared-host https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
docker compose up -d --build
```

本机入口 `http://127.0.0.1:3100`。数据、附件和备份持久保存在 Docker 卷；更新容器不清空业务数据。跨网络首选 Tailscale Serve，仅允许获准设备访问；Windows 主机登录 Tailscale 后运行 `scripts/enable-remote-access.ps1`。有公网域名时可选 Caddy HTTPS 与全站口令保护。

项目、有效设备配置、设置及尺寸库编辑会自动保存到主机。页面每 3 秒获取最新进度，旧版本修改会提示冲突；主机离线时显示提示并保留本机输入。关闭页面会尝试补存，保存成功以“已与主机同步”为准。

原有数据用完整 ZIP 数据包导入一次，之后各电脑共同使用主机数据；不需要反复传 ZIP 或把真实数据上传 GitHub。

## 本地 Node 模式（独立数据）

以下方式用于独立本地运行与开发。已迁入 Docker 的主机请使用 Docker 启动器，实时业务数据在 Docker 卷中，旧项目根目录的数据是迁移前保留副本。

环境要求：

```text
Node.js >= 20
npm >= 10
```

在另一台设备首次部署（Windows / macOS 均可）：

```bash
git clone https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
npm ci
npm run build
npm run start:open
```

开发模式：

```bash
npm ci
npm run dev
```

生产模式：

```bash
npm ci
npm run build
npm start
```

启动并自动打开浏览器：

```bash
npm run start:open
```

生产模式访问：

```text
http://127.0.0.1:3100
```

如果 3100 端口被占用：

```bash
PORT=3210 npm start
```

Windows PowerShell：

```powershell
$env:PORT=3210; npm start
```

macOS / Linux：

```bash
PORT=3210 npm start
```

## 项目结构

```text
app/client/          React 工作台界面
app/server/          Express 本地 API 服务
app/shared/          前后端共享类型定义
data/                本地 JSON 数据
attachments/         附件归档
backups/             保存前备份
scripts/             本地启动脚本
docs/                部署、产品和安全文档
```

前后端业务类型统一从 `app/shared/src/domain.ts` 转发引用，避免项目、一体机条目、设置和统计字段在长期维护中出现前后端不一致。

统计数据由后端集中处理，前端只消费后端返回的 `stats` 结构进行图表展示。寸数合并、屏幕类型分类、软删除排除、归档数量、设备方式统计等口径都在服务端统一完成。

## 数据目录

```text
data/database.json       项目主数据库
data/size-library.json   尺寸库
data/settings.json       设置
data/exports/            导出目录
attachments/             附件归档
backups/                 保存前备份
```

这些目录会在第一次启动时自动生成。它们属于本地运行数据，不会随 GitHub 同步。

推荐使用设置页的“导出完整数据包 ZIP”迁移真实数据。完整数据包包含：

```text
data/database.json       项目和一体机条目
data/settings.json       常用选项和设置
data/size-library.json   尺寸库
attachments/             效果图和三视图附件
```

在新设备部署并启动后，到“设置 / 导出 / 导入完整数据包”选择 ZIP 文件即可恢复项目档案、可编辑条目、附件和统计图。

CSV 导出只用于人工查看和表格留档，不适合作为完整迁移文件，因为 CSV 不包含附件、版本、归档状态、设置和尺寸库。

也可以手动复制：

```text
data/
attachments/
backups/   可选
```

GitHub 用来同步程序源码，不建议直接同步真实项目资料和附件。需要跨设备保持最新业务数据时，应升级为数据包导入/导出、局域网共享服务或云数据库方案。

## 尺寸清单字段

导入 CSV/XLSX 时，第一行建议使用：

```text
寸数,屏幕类型,外形长,外形宽,显示区域长,显示区域宽
```

也支持部分英文列名：

```text
inch,screenType,outerWidth,outerHeight,displayWidth,displayHeight
```

## 已实现

- 项目新建、编辑、归档。
- 一体机条目新建、复制、软删除。
- 尺寸库 CSV/XLSX 导入。
- 寸数 + 屏幕类型自动匹配尺寸参数。
- 自定义尺寸参数标记。
- 效果图多张上传、三视图单张上传/替换。
- 本地 JSON 保存、保存前备份。
- 统计数字卡片和柱状图。
- CSV 导出。
- 设置页维护常用选项。

## 部署检查

更完整的部署和安全检查见：

```text
docs/deployment-checklist.md
docs/local-deployment-github-security-proposal.md
```
