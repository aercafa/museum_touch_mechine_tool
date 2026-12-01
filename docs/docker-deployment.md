# Docker 部署与跨网络共享主机

更新：2026-12-01。用户已确定使用现有 Windows 主机和已有业务数据。其他 Windows/Mac 电脑访问同一主机，主机关机时显示离线提示。

## 1. 使用关系

```text
其他 Windows / Mac 浏览器
  → Tailscale 私有网络内的 HTTPS 地址
  → 主机 Tailscale Serve
  → 127.0.0.1:3100
  → Docker 工作台单实例
  → museum-workbench-data 持久化卷
       data/、attachments/、backups/
```

客户端只需浏览器和 Tailscale，不必各自运行一个数据库。Mac 拉取仓库后也能部署为主机，但两个独立 Docker 实例不会自动合并数据。已经选择当前 Windows 为主机时，Mac 日常直接访问主机地址即可。

Docker 配置支持 `linux/amd64` 与 `linux/arm64`。源码构建使用 Node 24；镜像不包含本机业务数据、附件、备份或 API Key。容器以非 root 用户运行，应用端口仅映射到主机回环地址，容器内监听 `0.0.0.0`。

## 2. Mac / Windows 首次拉取与启动

先安装并运行 [Docker Desktop](https://docs.docker.com/desktop/) 和 Git。当前新增功能分支为 `codex/docker-shared-host`，合并 main 前请显式拉取该分支：

```bash
git clone --branch codex/docker-shared-host https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
docker compose up -d --build
```

本机访问 `http://127.0.0.1:3100`。新建部署是空库，需要从旧工作台设置页导出完整 ZIP，再在新主机设置页导入。导入前会完整备份目标现有数据；导入是替换，不是合并。首次迁移应让其他编辑页面退出，避免旧页面继续向旧实例提交。

Mac 无需另外安装本地 Node/npm。Apple Silicon 使用 ARM64 基础镜像，Intel 使用 AMD64；不要把另一平台的 `node_modules` 复制进容器。

## 3. 当前 Windows 主机的跨网络入口

首选 [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)：仅在自己的 tailnet 内共享，适合普通电脑无固定公网 IP 或处于 NAT 后方的情况；不是公开给互联网所有人的网址，不需开启路由器端口映射。

1. 主机以管理员权限安装官方 Tailscale 并登录。客户端电脑安装并加入同一 tailnet，或按管理员授权加入；仅允许可信编辑设备访问主机。
2. 在主机项目根目录运行：

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/enable-remote-access.ps1
   ```

   脚本读取主机 Tailscale DNS 名称，更新本机 `.env` 中的允许来源，启动 Docker，再执行 `tailscale serve --bg http://127.0.0.1:3100`。如 Tailscale 提示开启 HTTPS，按其链接由本人确认，再运行一次。
3. 其他电脑打开脚本输出的 `https://主机名.尾网名.ts.net`。所有编辑、附件和统计都来自这台主机。

Mac 主机可手动执行等价流程：

```bash
tailscale serve --bg http://127.0.0.1:3100
tailscale serve status
```

把实际 HTTPS 地址写入 `.env` 的 `WORKBENCH_ALLOWED_ORIGINS`，再运行 `docker compose up -d`。macOS 的 Tailscale 命令行可用性按其安装方式配置；参考 [Serve 命令说明](https://tailscale.com/docs/reference/tailscale-cli/serve)。不要执行 `tailscale funnel`，本方案不需要公开互联网入口。

主机需要开机、不休眠、Docker Desktop 运行、Tailscale 已连接。`restart: unless-stopped` 可在 Docker 引擎恢复后重启容器，但不能保证主机未登录且 Docker Desktop 未启动时服务可用。

## 4. 保存、刷新与离线行为

- 项目信息和已完成必填项的设备配置按设置的自动保存间隔提交；设置与完整有效的尺寸库编辑约 1 秒后自动提交。
- 切换页面、页面隐藏或关闭时尝试补存。小型 JSON 写入使用 `fetch keepalive`；大文件上传不使用 keepalive，避免浏览器的请求体大小限制。
- 主机确认后显示“已与主机同步”。页面每 3 秒查询更新；其他电脑的新数据会刷新到未修改的表单和列表中。
- 正在编辑的表单不会被后台轮询覆盖。旧版本提交返回冲突提示，本机输入保留；先保留/复制输入，再明确载入主机版本并核对。
- 新条目用稳定客户端 ID 防止网络重试重复新增。主机把整个请求的读取、修改与写入串行处理，JSON 使用临时文件、同步落盘和重命名替换。
- 连接失败时已打开的页面显示“服务器暂时离线”，保留输入，主机恢复后重试。未填完寸数/屏幕类型的新条目只保留浏览器草稿，不参与统计，也不跨电脑同步。
- 首次成功访问后会缓存应用外壳，不缓存 API 或附件。已访问过的浏览器可在主机离线时重新打开页面看到提示；从未访问过的浏览器、已清空缓存或未完成外壳缓存时，只能显示浏览器自己的连接失败页。
- 浏览器强制终止、系统断电以及断网时关页不能保证补存成功。以“已与主机同步”为保存成功依据，未提交草稿保存在该浏览器。恢复草稿后仍使用原版本号进行冲突检查。

当前 JSON 存储限定一个写入服务实例。不要用多个容器/Node 进程共享同一数据目录，也不要把 Git pull 当成业务数据同步。

## 5. 运维与数据备份

```bash
docker compose ps
docker compose logs --tail 80
docker compose restart
docker compose stop
docker compose up -d
```

更新代码：先从设置页导出完整 ZIP 备份，`git pull` 后执行 `docker compose up -d --build`。重建、重启及普通 `docker compose down` 保留数据卷；不要使用 `down -v`、`docker volume rm` 或 prune 清理业务卷。

完整 ZIP 包含设置，可能包含 AI Key，按业务资料保管；不要提交到 GitHub。普通保存前的 JSON 备份不含附件，应定期导出完整 ZIP 并保留另一介质副本。容器卷属于本机 Docker，Docker Desktop 卸载/重置前须导出。

主机原有 `data/` 和 `attachments/` 是迁移前保留资料；切换后实时数据在 Docker 卷，不会回写旧目录。现有 Windows 快捷方式在本机部署标记存在时会走 Docker 启动器，避免启动旧库。也可直接运行 `scripts/start-shared-host.ps1`。

## 6. 可选：有公网域名时使用 Caddy

仅在有域名、正确 DNS 和可达 80/443 端口时使用。复制 `.env.example` 为 `.env`，设置真实域名、用户名和 bcrypt 口令哈希。用以下命令交互生成哈希，避免把口令写入命令历史：

```bash
docker run --rm -it caddy:2-alpine caddy hash-password
docker compose -f compose.yaml -f compose.https.yaml up -d --build
```

把生成的哈希用单引号写入 `.env` 的 `WORKBENCH_AUTH_HASH`，保留 `$` 字符。Caddy 为全站页面、API 和附件加 Basic Auth，并管理 HTTPS；不能只给首页加口令。参考 [Caddy Basic Auth](https://caddyserver.com/docs/caddyfile/directives/basic_auth) 与 [自动 HTTPS](https://caddyserver.com/docs/automatic-https)。本机部署默认不启用这一公网入口。

## 7. 验证与边界

`npm test` 构建并执行隔离 API 与保存会话测试，覆盖并发、版本冲突、重复提交、离线重试、关闭时补存和重启持久化。运行证据与本机迁移结果见根目录 [HANDOFF](../HANDOFF.md) 的最新接续段。本机已有资料不用于破坏性测试；跨网络实测需完成 Tailscale 登录，并在另一台获准电脑打开实际地址。
