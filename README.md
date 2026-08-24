# 博物馆一体机统计工作台

本项目是本地运行的 MVP 工作台，用于统计博物馆项目中的一体机设备信息。

## 启动

开发模式：

```bash
npm install
npm run dev
```

生产模式：

```bash
npm install
npm run build
npm start
```

生产模式访问：

```text
http://127.0.0.1:3100
```

## 数据目录

```text
data/database.json       项目主数据库
data/size-library.json   尺寸库
data/settings.json       设置
data/exports/            导出目录
attachments/             附件归档
backups/                 保存前备份
```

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
