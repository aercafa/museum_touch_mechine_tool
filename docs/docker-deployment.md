# 主机维护、外部观看与跨网络部署

更新：2026-12-11。

## 为什么 Mac 打开后没有数据

`127.0.0.1` / `localhost` 始终指当前电脑。Mac 打开这个地址，访问的是 Mac 自己的服务；在 Mac 独立启动主机 Compose 会创建另一份空库。Windows 主机已有的数据不会随 GitHub 源码或 Docker 镜像自动复制。

本项目采用一台主机作为业务数据源。观看终端从主机读取项目、阶段、说明、设备配置、效果图和三视图，不需要反复导入 ZIP，也不应把业务资料提交公开仓库。

## 两种角色

| 角色 | 运行方式 | 数据位置与权限 |
| --- | --- | --- |
| Windows 主机 | `compose.yaml` | 唯一业务数据库、附件及备份卷；`/edit` 维护 |
| Mac 等观看终端 | 首选浏览器直接打开主机共享网址 | 从主机即时读取，首页用于项目展示和汇报 |
| 可选本地观看容器 | 仅运行 `compose.viewer.yaml` | 无本地数据库、无业务卷；代理主机的展示数据和图片，禁止写入及维护接口 |

不要在每台电脑运行独立主机库后期待自动合并。观看端上游必须是实际 Windows 主机地址，不能填写 Mac 自己的 localhost。

## 当前主机与数据

Windows 本机入口为 `http://127.0.0.1:3100/`，维护入口为 `http://127.0.0.1:3100/edit`。实时数据在 Docker 卷 `museum-workbench-data` 的 `/var/lib/museum/` 下，包含 `data/`、`attachments/`、`backups/`。

原项目目录中的旧 `data/` 和 `attachments/` 保留作迁移前基线，不是 Docker 的实时写入位置。本机标记见 `deploy/local-host.json`，不会上传 Git。

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail 50 workbench
```

Docker 更新和重启保留业务卷。不要执行 `down -v`、删除卷或重置 Docker Desktop 来修复空库，先确认是否连到了正确主机。

## 主机跨网络入口：容器内 Tailscale

主机采用官方 Tailscale 容器的 userspace 模式，不需要在 Windows 管理员权限下安装 VPN 服务。认证状态保存在专用 Docker 卷中，主机仍需开机、Docker Desktop 运行且网络在线。

```bash
docker compose -f compose.yaml -f compose.tailscale.yaml up -d
docker compose -f compose.yaml -f compose.tailscale.yaml logs --tail 20 tailscale
```

由本人打开日志中的 `login.tailscale.com` 认证链接，登录并授权 **museum-workbench** 加入自己的 tailnet。该链接及认证状态不要上传 GitHub。Mac 等客户端安装 Tailscale 并连接到同一获准网络。

首次认证等待时间设为 30 分钟，避免容器默认 60 秒启动超时在用户登录前反复重启。认证链接过期时重新查看当前容器日志，不使用旧链接。

Windows 完成授权后，在主机项目根目录运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/enable-remote-access.ps1
```

脚本读取容器的 Tailscale DNS 名称，写入本机 `.env` 的允许来源和公开给获准设备的访问地址，并输出项目展示及维护地址。如账户尚未开启 HTTPS，需按 Tailscale 的提示由本人开通，再验证 Serve 状态：

```bash
docker compose -f compose.yaml -f compose.tailscale.yaml exec -T tailscale tailscale status
docker compose -f compose.yaml -f compose.tailscale.yaml exec -T tailscale tailscale serve status
```

`deploy/tailscale-serve.json` 仅在 tailnet 内提供 HTTPS，Funnel 关闭。不开放路由器公网端口。参考 [Tailscale 容器](https://tailscale.com/docs/features/containers/docker)、[userspace 网络](https://tailscale.com/docs/concepts/userspace-networking)及 [Serve](https://tailscale.com/docs/features/tailscale-serve)。

## Mac 观看与汇报

### 首选：只打开主机共享地址

在 Mac 连接 Tailscale 后，浏览器打开主机实际的 `https://museum-workbench.尾网名.ts.net/`。不用在 Mac 新建数据库，也不必安装 Node/npm。页面顶部显示数据主机和连接状态。

首页提供项目一览、搜索、阶段筛选、项目说明、配置与设计图、三视图放大，以及汇报模式；统计放在“设备分布”。主机维护时保存，观看端自动更新内容，不改变正在观看的项目。

### 需要 Mac 本地 Docker 入口时

```bash
git clone https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
cp .env.viewer.example .env.viewer
```

编辑 `.env.viewer`：

```text
WORKBENCH_UPSTREAM_URL=https://Windows主机实际共享域名
VIEWER_PORT=3100
```

然后运行：

```bash
docker compose --env-file .env.viewer -f compose.viewer.yaml up -d --build
```

此时 Mac 的 `http://127.0.0.1:3100` 是观看网关，所有内容仍由 Windows 主机提供。Docker 网络需能解析并连接上游主机；若客户端 Docker 的 VPN/DNS 不通，优先在 Mac 浏览器直接打开主机共享地址。

若之前启动过 Mac 独立主机，先在原目录执行 `docker compose stop workbench` 释放端口，保留旧卷。观看端会拒绝另一个观看端作为上游，错误地址或主机下线会明确报错，不用空项目数组伪装成功连接。

## 实时同步与离线

- 项目和有效设备配置编辑自动保存，设置及尺寸库也会提交到主机。主机确认后显示“已与主机同步”。
- 主机写入成功后用 SSE 主动通知，展示端立即重新读取项目快照，包括文字、进度与图片索引。断线重连、定时轮询和窗口恢复焦点继续校准最新状态。
- 正在编辑的本机表单不会被刷新覆盖。旧版本提交会提示冲突并保留输入；项目展示不会显示已软删除的数据。归档项目仍可用于浏览与汇报。
- 观看端接口不返回设置、API Key 或主机数据路径；独立观看容器拒绝维护 API 和写入请求。主机直接访问的 `/edit` 是可信维护入口，尚未建设多用户角色系统。
- 主机关闭时，已打开的页面显示“主机离线 / 上次接收的资料”，不会把旧内容称为最新。之前已成功访问并缓存外壳的浏览器，重新打开可显示离线提示；从未访问或清过缓存时，只能显示浏览器的连接失败页。
- 新条目未完成必填项时只留本浏览器草稿。关闭页面会尝试补存，强制终止或断网不能保证提交成功，以主机保存确认状态为准。

## 备份、升级与恢复

先从主机维护页导出完整 ZIP，更新源码后重建镜像：

```bash
git pull
docker compose -f compose.yaml -f compose.tailscale.yaml up -d --build
```

完整 ZIP 包含主库、尺寸库、设置和附件，可能包含 AI Key，应作为业务资料保管；CSV 只适合表格查看。普通 JSON 保存前备份不包含附件，应定期另存完整 ZIP。

单个主机库仅允许一个写入服务实例。停止或重建容器保留数据卷；用户有手工编辑、待迁移资料或原始备份时，不以“清空重装”处理。

有公网域名与 80/443 可达条件时，仍可使用 `compose.https.yaml` 和 Caddy 全站口令保护，详见 `.env.example` 与 `deploy/Caddyfile`。本机默认采用私有 Tailscale 入口。

验收命令：`npm test`。当前覆盖并发、版本冲突、重复新增、离页保存、离线重试、重启持久化、观看网关读取/图片/实时通知/禁止写入、上游指向自身、离线外壳的懒加载模块缓存，以及附件跨文件系统归档与失败清理。实际部署与数据核验记录见 [HANDOFF](../HANDOFF.md)。

## 上传效果图或三视图报 EXDEV

旧版将 `/tmp/museum-workbench-uploads` 中的上传文件直接 `rename` 到 `/var/lib/museum/attachments`。容器临时目录和挂载的数据卷通常属于不同文件系统，Linux 会拒绝这次移动并返回 `EXDEV`；普通本机运行时两处在同一磁盘，可能不会触发。

修复版保留同文件系统的直接移动；遇到 `EXDEV` 时先复制到附件目录的独立暂存文件，完成写入并同步后，在目标文件系统内重命名，之后删除原临时文件、写入业务索引。复制、同步或发布失败时保留原上传文件，清理不完整暂存文件，不登记失败附件。权限、磁盘空间等其他错误仍正常报错。临时接收目录继续放在系统临时区，避免完整数据包导入清理附件目录时影响排队中的上传。

先导出主机当前完整 ZIP，再拉取修复并仅重建主机服务：

```bash
git pull
docker compose -f compose.yaml -f compose.tailscale.yaml up -d --build --no-deps workbench
```

原业务卷保留，Tailscale 服务无需重新认证。刷新维护页后重新选择之前上传失败的图片；失败请求没有写入图片索引，不会自动出现在项目中。验收应在挂载数据卷的容器内实际上传效果图、替换三视图，再从观看端读取图片并重启主机检查持久化。
