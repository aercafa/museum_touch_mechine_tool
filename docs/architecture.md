# 架构说明

## 当前主机与展示架构（2026-12-01）

- `/` 是以项目资料和设计图片为核心的展示/汇报界面；`/edit` 是原维护界面。
- 主机以同一业务卷保存项目、附件、尺寸库和设置。`GET /api/presentation/state` 返回过滤软删除后的项目和统计、主机标识、修订号、接收时间，不返回设置及密钥。
- `GET /api/presentation/events` 通过 SSE 通知写入成功后的变化；客户端获取新快照，定时查询负责断线校准。编辑表单继续使用版本冲突保护。
- 配置 `WORKBENCH_UPSTREAM_URL` 时进程只启动观看网关，不初始化本地业务存储。网关只转发展示数据、SSE 和附件，拒绝其他 API 与写入操作。主机离线返回 503，不使用空库回退。
- `compose.yaml` 用于主机；`compose.viewer.yaml` 必须单独用于观看端。Mac localhost 是 Mac 自己，只有观看网关明确连接主机后才能用本地端口浏览同一份实时资料。
- `compose.tailscale.yaml` 提供容器内 userspace 入口；用户授权后在私有 tailnet 中提供 HTTPS，不开放 Funnel。详细操作见 [部署指南](docker-deployment.md)。

## 模块边界

```text
app/client/   只负责界面、表单交互、图表展示和用户反馈
app/server/   负责 API、文件读写、附件归档、导入导出、备份和统计计算
app/shared/   负责前后端共享类型
```

前端不维护业务统计口径。项目数量、一体机总数、寸数合并、屏幕类型分类、设备方式统计、软删除过滤和归档数量都由后端 `calculateStats` 统一处理。

## 共享类型

共享类型集中在：

```text
app/shared/src/domain.ts
```

前端通过 `app/client/src/types/domain.ts` 转发引用，后端通过 `app/server/src/types.ts` 转发引用。后续字段变更应优先修改共享类型，再修正对应表单、API 和数据迁移逻辑。

## 统计接口

`GET /api/state` 返回完整工作台状态：

```text
database     项目和一体机条目
settings     常用参数和运行设置
sizeLibrary  尺寸库
stats        后端预计算统计数据
```

`stats.quantityByInch` 已按寸数合并，同寸数不会因显示/触摸或括号备注拆分。具体屏幕类型明细保留在 `details` 和 `screenTypes` 中，供图表悬停提示或导出使用。

`stats.quantityByInchByCategory` 是后端预计算的分类筛选结果，前端点击筛选按钮时只切换现成数据，不重新计算统计。

## 完整数据迁移

CSV 导出只用于人工查看，不用于程序迁移。完整迁移使用 ZIP 数据包：

```text
GET  /api/export/full.zip
POST /api/import/full-package
```

完整数据包包含项目数据库、尺寸库、设置和附件归档。导入时服务端会先备份当前本机数据，再替换为数据包内容，并把设置中的数据目录和附件目录改成本机路径。

## 跨平台原则

- 不写死 Windows 盘符或绝对路径。
- 后端运行目录基于 `process.cwd()`。
- 文件路径统一使用 Node `path.join` / `path.resolve`。
- 打开文件位置按 `process.platform` 分流到 Explorer、Finder 或 `xdg-open`。
- GitHub 仓库只保存源码和文档，不保存本地业务数据、附件、备份和构建产物。
