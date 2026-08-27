# 部署检查表

## 结论

当前 GitHub 仓库可以在另一台设备上拉取、安装、构建并启动。

本次已模拟验证：

- `git clone` 成功
- `npm ci` 成功
- `npm run typecheck` 成功
- `npm run build` 成功
- 首次启动后自动创建 `data/`、`attachments/`、`backups/`
- `GET /api/state` 返回空数据库和默认设置

## 新设备部署步骤

```bash
git clone https://github.com/aercafa/museum_touch_mechine_tool.git
cd museum_touch_mechine_tool
npm ci
npm run build
npm run start:open
```

浏览器入口：

```text
http://127.0.0.1:3100
```

如果端口被占用，Windows PowerShell 可用：

```powershell
$env:PORT=3210; npm run start:open
```

macOS / Linux 可用：

```bash
PORT=3210 npm run start:open
```

## 必要环境

- Node.js `>= 20`
- npm `>= 10`
- Git
- 现代浏览器：Chrome、Edge、Safari

仓库包含 `.nvmrc`，使用 nvm 的设备可以执行：

```bash
nvm use
```

## 跨平台兼容说明

- 运行时目录基于 `process.cwd()` 创建，不依赖 Windows 的 `F:\` 路径。
- 目录拼接统一使用 Node `path.join`，可兼容 Windows 的反斜杠和 macOS/Linux 的斜杠。
- 附件“打开文件位置”按系统区分：Windows 使用 Explorer，macOS 使用 Finder，Linux 使用 `xdg-open`。
- `npm run start:open` 会根据系统调用默认浏览器打开本地地址。
- Windows 快捷方式和桌面启动器不是跨平台部署必需项；macOS 拉取源码后使用 npm 命令运行。

## 数据与统计口径

- 前后端业务类型统一由 `app/shared/src/domain.ts` 定义。
- 后端负责数据处理和统计聚合，前端只负责展示图表和交互筛选。
- 软删除项目和条目默认不参与统计。
- 寸数统计由后端合并同寸数数据，显示/触摸等设备方式只作为明细保留。
- 导出寸数统计 CSV 与统计页保持同一口径。

## GitHub 不同步的本地数据

以下目录被 `.gitignore` 排除：

```text
data/
attachments/
backups/
dist/
node_modules/
```

这意味着 GitHub 只保存程序源码和文档，不保存真实项目数据。

## 迁移真实数据到另一台设备

推荐方式：

1. 旧设备进入“设置 / 导出”，点击“导出完整数据包 ZIP”。
2. 新设备按部署步骤启动程序。
3. 新设备进入“设置 / 导出”，选择 ZIP，点击“导入完整数据包”。
4. 导入完成后，项目档案、可编辑条目、附件和统计图会自动恢复。

CSV 导出不是完整迁移文件。CSV 只适合人工查看，不包含附件、设置、尺寸库、版本状态和归档信息。

也可以手动复制：

```text
data/database.json
data/settings.json
data/size-library.json
attachments/
```

可选复制：

```text
backups/
```

复制时建议先关闭本地服务，避免写入中的 JSON 文件被复制到一半。

完整数据包导入会替换当前本机数据，导入前服务端会自动把当前数据打包备份到 `backups/`。

## 常见问题

### npm ci 失败

检查 Node 和 npm 版本：

```bash
node -v
npm -v
```

建议使用 Node.js 20 LTS 或更新版本。

### npm start 后打不开

先确认是否已经构建：

```bash
npm run build
npm start
```

再访问：

```text
http://127.0.0.1:3100
```

### 端口被占用

临时换端口：

```powershell
$env:PORT=3210; npm start
```

### GitHub 仓库是 public

当前仓库是公开仓库。源码可以公开，但不要把真实业务数据、附件、API Key 手动加入 Git。

部署给内部长期使用时，建议改为 Private 仓库。

## 后续建议

- 增加真实缩略图生成，避免附件多时直接加载原图。
- 收紧 CORS，只允许本地访问。
- 增加上传文件大小限制。
- 增加一键备份脚本。
- 稳定后评估 Tauri 桌面封装。
