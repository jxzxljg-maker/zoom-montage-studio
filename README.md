<p align="center">
  <img src="assets/logo.png" width="112" height="112" alt="Zoom Montage Studio Logo" />
</p>

<h1 align="center">无限画中画工作台 · Zoom Montage Studio</h1>

<p align="center">
  把普通照片一键做成「电影感无限递归画中画 · 抽帧定格」卡点大片
</p>

<p align="center">
  <img src="https://img.shields.io/badge/UI-Apple%20Pro%20Darkroom-1c1c1f?style=flat-square" alt="UI" />
  <img src="https://img.shields.io/badge/Export-1080P%20%7C%202K%20%7C%204K-f5a623?style=flat-square" alt="Export" />
  <img src="https://img.shields.io/badge/Stack-React%20%2B%20FastAPI%20%2B%20FFmpeg-30d158?style=flat-square" alt="Stack" />
</p>

---

## 核心亮点

- **全自动一键成片**：直接拖入照片（推荐 14 张，任意张数均自动适配），自动套用内置 15 鼓点卡点节奏 + **四角防挡脸错位排版算法**，实时预览不满意可一键「换一批排版」，10 秒导出 2K 超清成片。
- **专业手动精调**：逐帧像素级标定小图位置（支持对齐瞳孔、窗框、建筑线条），支持 **100%–600% 视口放大**、全屏标定、三分线、透明度叠影、80 步撤销重做（`Ctrl+Z` / `Ctrl+Shift+Z`）、长按拖拽排序。
- **电影感一拍 N 抽帧**：支持一拍三（10 fps）/ 一拍四（7.5 fps）/ 一拍五（6 fps）抽帧质感、首尾无限无缝闭环、自动提取 MP4/MOV 视频音轨。
- **苹果级暗房体验**：纯中性炭黑界面不干扰调色观感，本地工程自动保存、刷新不丢进度，支持桌面快捷方式**双击独立窗口一键启动**（零黑框打扰）。

---

## 极速上手（两种方式）

### 方式一：发给你的 AI Agent 一键搞定（最推荐，零配置）

打开任意支持本地终端的 AI Agent（如 Antigravity、豆包工作版、WorkBuddy、Cursor、Trae 等），直接粘贴下面这段话：

> 请帮我把 GitHub 仓库 `https://github.com/jxzxljg-maker/zoom-montage-studio` 克隆到本地一个合适的目录，帮我检查并准备好 Node.js（pnpm）、Python（或 uv）和 FFmpeg 环境，运行项目里的 `install.bat` 完成依赖安装并自动在桌面创建带图标的快捷方式，最后帮我启动工作台。

### 方式二：手动运行（Windows）

**前置环境**：[Node.js](https://nodejs.org/)（安装 `pnpm`：`npm i -g pnpm`）、[Python 3.10+](https://www.python.org/)（或 `uv`）、[FFmpeg](https://ffmpeg.org/)（可用 `winget install Gyan.FFmpeg` 一键安装）。

```bash
git clone https://github.com/jxzxljg-maker/zoom-montage-studio.git
cd zoom-montage-studio
```

1. **首次初始化**：双击运行 `install.bat`（自动安装前后端依赖，并在桌面创建带专属图标的 **「无限画中画工作台」** 快捷方式）。
2. **日常使用**：以后直接双击桌面的 **「无限画中画工作台」** 图标即可静默启动并以独立应用窗口打开（或直接双击项目内的 `start.bat`）。

---

## 界面与使用指南

### 1. 主页双入口
打开工作台后，主页提供两种创作模式（且随时可在顶部栏无缝切换，照片与进度完全互通）：
- **全自动一键成片**：适合快速出片，拖入照片后系统自动配乐、卡点、防挡脸排版，右侧实时预览，一键导出 2K 成片。
- **专业手动标定**：适合精雕细琢的视觉创作者，进入三栏暗房工作区逐张微调。
- 下方 **最近项目** 自动记录你处理过的每个照片文件夹，带封面缩略图，点一下即可秒速恢复上次进度。

### 2. 专业手动标定快捷键
| 操作 | 快捷键 / 手势 |
| :--- | :--- |
| 缩放小图 | 选中时滚轮 / 拖动四角微手柄 / `+` `-` 键 |
| 像素微调小图 | 方向键 `↑ ↓ ← →`（按住 `Shift` 加速） |
| 放大/平移画布 | `Ctrl + 滚轮`（最大 600%），按住 `空格 + 拖拽` 平移 |
| 隐藏/显示小图边框 | 点击大图空白处隐藏，点击小图恢复 |
| 确认并标定下一张 | `Enter` |
| 撤销 / 重做 | `Ctrl + Z` / `Ctrl + Shift + Z` |
| 退出全屏标定 | `Esc` |

### 3. 本地隐私与文件收纳
- **100% 本地运行**：所有照片、音频与导出视频均仅在你的本机处理，不上传任何云端服务器。
- 导出成片默认保存在项目目录 `renders/` 下，渲染完成后可直接弹窗循环观看、下载或一键定位文件夹。

---

## 技术架构（面向开发者）

```text
zoom-montage-studio/
├── packages/core/     # 纯 TypeScript 核心数学引擎（零 DOM 依赖，可直接移植至小程序）
├── frontend/          # React + Vite + TypeScript 苹果暗房可视化标定与实时预览
├── backend/           # Python + FastAPI + Pillow + FFmpeg 本地扫描与 2K/4K 渲染管线
├── assets/            # 专属应用图标（logo.png / app.ico）
├── install.bat        # Windows 一键安装依赖 + 创建桌面快捷方式
└── start.bat          # Windows 静默一键启动（独立窗口模式）
```

---

如果这个工具帮到了你，欢迎右上角点个 **Star ⭐** 支持一下！
