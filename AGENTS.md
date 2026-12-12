# 无限画中画工作台（Zoom Montage Studio）项目规范

> **中文名**：无限画中画工作台  
> **目录位置**：`h:\ai\antigravity\自媒体\zoom-montage-studio`  
> **GitHub 仓库**：`jxzxljg-maker/zoom-montage-studio`（当前 Private，打磨成熟后转 Public 开源）

本文件为本子项目的**独立项目记忆**，不与 `自媒体/` 下其他子项目串线。任何新对话接手本项目迭代时，**第一步必须先读本文件与同目录下的 `ROADMAP.md`**。

---

## 1. 统一术语约定（严禁混淆）
- **大图**：当前画面作为底图的那张照片。
- **小图**：嵌在大图里面、可以被用户拖拽/缩放/对齐的那张照片（即上一张图）。

## 2. 技术栈与解耦架构
- **核心算法层 `packages/core/`**（纯 TypeScript，**严禁引入任何 DOM / 浏览器依赖**）：
  - 负责无限递归画中画坐标计算、指数空间插值、一拍 N 抽帧调度表、Cover 居中裁切。
  - 设计目标：未来可直接零重写移植到微信 / 抖音 / 小红书小程序（UniApp / Taro Canvas 2D）。
- **前端界面 `frontend/`**：React + Vite + TypeScript（端口 `5173`，通过 Vite 代理 `/api` 到后端 `8765`）。
- **本地后端 `backend/`**：Python (`uv` 隔离环境 `backend/.venv`) + FastAPI + Pillow + FFmpeg（端口 `8765`）。
- **环境复用红线**：严格遵守 `H:\ai\toolbox\TOOLBOX.md`，复用全局 `pnpm`、`uv`、`FFmpeg`，严禁重复安装。

## 3. 文件收纳与目录结构规范
- 所有测试产物、导出成片统一放进 `renders/`（已被 `.gitignore` 忽略），**严禁把任何临时脚本或视频输出到外层 `自媒体/` 根目录**。
- 用户拖拽上传生成的临时工作区目录统一落在 `backend/workspaces/`（已忽略，严禁提交到 Git）。
- 用户图片文件夹内自动保存的工程进度文件名为 `.zoom-montage-project.json`。

## 4. 标准开发者 Git 快照流（强制执行）
1. **分支开发**：每个大版本从 `main` 切出独立分支（如 `feat/v3`），每完成一个独立功能模块就做一次 `git commit + git push` 快照，确保随时可回滚。
2. **版本发布**：每个大版本验收通过（`pnpm typecheck` + `pnpm build:web` + 浏览器实测无报错）后，以 `--no-ff` 合入 `main`，打正式标签 `vX.Y.Z` 并推送到 GitHub。
3. **同步进度**：每次大版本结束或阶段收尾时，必须同步更新 `ROADMAP.md`。
4. **一键启动**：项目根目录保留 `start.bat`，供用户双击一键启动前后端。

## 5. 新对话接棒 SOP
当用户新开对话继续迭代本项目时，Agent 应自动执行：
1. 读取 `zoom-montage-studio/AGENTS.md` 与 `zoom-montage-studio/ROADMAP.md`；
2. 执行 `git status` 与 `git log -n 5 --oneline` 确认当前最新分支和标签；
3. 按用户需求从 `main` 切出对应版本分支（如 `feat/v3`）直接开始迭代，无需用户重复解释背景。
