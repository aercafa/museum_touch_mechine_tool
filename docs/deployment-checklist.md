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

## 必要环境

- Node.js `>= 20`
- npm `>= 10`
- Git
- 现代浏览器：Chrome、Edge、Safari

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

如需迁移已有项目档案，需要从旧设备复制：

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
