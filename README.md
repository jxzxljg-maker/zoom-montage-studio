<p align="center">
  <img src="assets/logo.png" width="112" height="112" alt="Zoom Montage Studio Logo" />
</p>

<h1 align="center">无限画中画工作台 · Zoom Montage Studio</h1>

<p align="center">
  <b>Local-first Infinite Picture-in-Picture & Stop-Motion Zoom Montage Studio</b><br/>
  把普通照片一键做成「电影感无限递归画中画 · 无限缩放 · 一拍N抽帧定格」卡点大片
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-30d158?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/UI-Apple%20Pro%20Darkroom-1c1c1f?style=flat-square" alt="UI" />
  <img src="https://img.shields.io/badge/Export-1080P%20%7C%202K%20%7C%204K-f5a623?style=flat-square" alt="Export" />
  <img src="https://img.shields.io/badge/Stack-React%20%2B%20FastAPI%20%2B%20FFmpeg-0a84ff?style=flat-square" alt="Stack" />
</p>

<p align="center">
  <a href="https://github.com/jxzxljg-maker/zoom-montage-studio/releases/download/v5.0.0/ZoomMontageStudio_v5_Demo.mp4"><b>▶ 观看 20 秒完整功能演示视频 (Watch 20s Demo Video)</b></a>
  &nbsp;·&nbsp;
  <a href="#极速上手两种方式">快速开始</a>
  &nbsp;·&nbsp;
  <a href="#english-overview">English Overview</a>
</p>


https://github.com/user-attachments/assets/fd7ab626-b853-4f12-9e8c-91d6d159f6ac


---

## 核心亮点

- **全自动一键成片**：直接拖入照片（推荐 14 张，任意张数均自动适配），自动套用内置 15 鼓点卡点节奏 + **四角防挡脸错位排版算法**，实时预览不满意可一键「换一批排版」，10 秒导出 2K 超清成片。
- **专业手动精调**：逐帧像素级标定小图位置（支持对齐瞳孔、窗框、建筑线条），支持 **100%–600% 视口放大**、全屏标定、三分线、透明度叠影、80 步撤销重做（`Ctrl+Z` / `Ctrl+Shift+Z`）、长按拖拽排序。
- **电影感一拍 N 抽帧**：支持一拍三（10 fps）/ 一拍四（7.5 fps）/ 一拍五（6 fps）抽帧定格质感、首尾无限无缝闭环、自动提取 MP4/MOV 视频音轨。
- **苹果级暗房体验**：纯中性炭黑界面不干扰调色观感，本地工程自动保存、刷新不丢进度，支持桌面快捷方式**双击独立窗口一键启动**（零黑框打扰，100% 本地运行不上传云端）。

---

## 极速上手（两种方式）

### 方式一：发给你的 AI Agent 一键搞定（最推荐，零配置）

打开任意支持本地终端的 AI Agent（如 Antigravity、豆包工作版、WorkBuddy、Claude Code、Cursor、Trae 等），直接粘贴下面这段话：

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

---

## English Overview

**Zoom Montage Studio** is an open-source, local-first desktop web studio for creating viral **infinite zoom / nested picture-in-picture (Droste effect) stop-motion photo montage videos** with beat synchronization and 2K/4K FFmpeg rendering.

- **Use cases**: Infinite zoom photo recap, recursive picture-in-picture transition, stop-motion / step-frame (animate on 3s/4s/5s) music beat-sync reels for TikTok, Instagram Reels, Xiaohongshu, and Douyin.
- **Two seamless workflows**:
  1. **Auto 1-Click Mode**: Drag & drop photos -> automatic anti-face-overlap recursive layout + beat-synced audio -> instant real-time Canvas preview -> 2K export.
  2. **Pro Manual Darkroom**: Pixel-accurate PiP alignment (align pupils, windows, architectural lines) with up to 600% zoom, rule-of-thirds grid, 80-step Undo/Redo, custom audio/video soundtrack extraction, and seamless infinite looping.
- **Zero-DOM Core Engine (`packages/core`)**: Pure TypeScript recursive geometry, exponential-space zoom interpolation, and step-frame scheduler—designed for easy porting to Mini-Programs or other Canvas runtimes.
- **For AI Agents**: Clone this repository, ensure `pnpm`, `python` (or `uv`), and `ffmpeg` are available, then run `install.bat` and `start.bat` (Windows) or start `backend/main.py` + `pnpm dev:web` (macOS/Linux).

---

## 技术架构（Architecture）

```text
zoom-montage-studio/
├── packages/core/     # Pure TypeScript recursive zoom math engine (zero DOM dependency)
├── frontend/          # React + Vite + TypeScript Apple Pro Darkroom UI & Canvas preview
├── backend/           # Python + FastAPI + Pillow + FFmpeg local scanner & 2K/4K renderer
├── assets/            # App icon (logo.png / app.ico)
├── install.bat        # Windows 1-click dependency setup + desktop shortcut creator
└── start.bat          # Windows silent standalone app-window launcher
```

## 开源协议（License）

本项目采用 [MIT License](LICENSE) 开源协议，个人与商业均可免费使用与修改，欢迎右上角点个 **Star ⭐** 支持！
