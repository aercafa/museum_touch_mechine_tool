# 文博项目档案与展示工作台

本项目用于维护博物馆项目资料、设备配置与设计成果，并为外部终端提供浏览和汇报界面。Windows 主机保存唯一业务数据，其他终端读取主机最新项目与图片。

## 项目接续

先读 [HANDOFF.md](HANDOFF.md)：包含 2026-12-01 核对的前端、后端、JSON 数据存储、部署与迁移方案、数据快照及历史文档和实现之间的差异。

## Mac / 外部观看终端：连接主机，不建立新数据库

**Mac 上的 127.0.0.1 指向 Mac 自己，不是 Windows 主机。** 独立运行主机 Compose 会创建一份空库，GitHub 和 Docker 镜像不包含业务资料。

首选：在已获准联网的 Mac 浏览器打开 Windows 主机的实际共享 HTTPS 网址。首页是项目展示：项目一览、阶段、设备配置、效果图/三视图、大图预览与汇报模式；主机保存后主动通知页面更新。

若希望在 Mac 本地运行观看端，则拉取源码后配置上游地址：

```bash
git clone https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
cp .env.viewer.example .env.viewer
# 编辑 .env.viewer，把 WORKBENCH_UPSTREAM_URL 填为 Windows 主机实际共享网址
docker compose --env-file .env.viewer -f compose.viewer.yaml up -d --build
```

观看端没有本地业务数据库，项目、图片和实时通知均直接来自主机；只提供观看接口，无法通过它修改项目。如果之前在 Mac 启动了独立主机服务，先在原项目目录执行 `docker compose stop workbench` 释放端口，原卷保留。

## Windows 主机：维护、存储和共享

主机使用 `docker compose up -d --build`。首页 `/` 用于展示和汇报，`/edit` 用于维护与自动保存。现有业务数据在 Docker 卷中，不因更新镜像清空。

跨网络优先使用容器内 Tailscale，无需在 Windows 安装系统服务：

```bash
docker compose -f compose.yaml -f compose.tailscale.yaml up -d
docker compose -f compose.yaml -f compose.tailscale.yaml logs --tail 20 tailscale
```

由本人打开日志中的认证链接并授权此主机加入自己的 tailnet；Mac 连接同一获准网络后访问该主机地址。未完成网络授权前，Mac 无法读取主机数据。不要把真实资料提交到公开仓库来填充空库。

详细步骤、实时更新和离线说明见 [部署指南](docs/docker-deployment.md)，方案依据见 [决策记录](docs/shared-host-design.md)。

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
