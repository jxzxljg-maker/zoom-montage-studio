# Zoom Montage Studio

可视化「无限画中画 · 抽帧定格」蒙太奇标定与渲染工作台。

## 架构概览
- `packages/core`：纯 TypeScript 核心数学引擎（无限递归画中画几何计算、指数空间步进、一拍N抽帧调度、Cover 裁切），零 DOM 依赖，便于未来移植至微信/抖音/小红书小程序。
- `frontend`：React + Vite + TypeScript 可视化标定画布与实时预览界面。
- `backend`：Python + FastAPI + Pillow + FFmpeg 本地文件夹扫描、缩略图服务与 2K/4K 高精度渲染管线。
