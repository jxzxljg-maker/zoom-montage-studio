@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title 无限画中画工作台 · 一键初始化安装

echo ==================================================
echo   无限画中画工作台 (Zoom Montage Studio) 初始化
echo ==================================================
echo.

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 pnpm，请先安装 Node.js 并执行: npm i -g pnpm
  pause
  exit /b 1
)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo [提示] 未在 PATH 中检测到 ffmpeg，本地导出视频需要 ffmpeg。
  echo        建议安装: winget install Gyan.FFmpeg
  echo.
)

echo [1/3] 正在安装前端与核心算法依赖...
call pnpm install
if errorlevel 1 (
  echo [错误] pnpm install 失败，请检查网络连接。
  pause
  exit /b 1
)

echo.
echo [2/3] 正在准备 Python 后端虚拟环境...
cd /d "%~dp0backend"
where uv >nul 2>nul
if not errorlevel 1 (
  if not exist ".venv" uv venv .venv
  uv pip install --python .venv\Scripts\python.exe -r requirements.txt
) else (
  if not exist ".venv" python -m venv .venv
  .venv\Scripts\python.exe -m pip install -r requirements.txt
)
if errorlevel 1 (
  echo [错误] Python 依赖安装失败，请确认已安装 Python 3.10+ 或 uv。
  pause
  exit /b 1
)

cd /d "%~dp0"
echo.
echo [3/3] 正在创建桌面快捷方式（带专属图标）...
call "%~dp0创建桌面快捷方式.bat" --silent

echo.
echo ==================================================
echo   安装完成！以后直接双击桌面「无限画中画工作台」即可使用
echo ==================================================
echo.
exit /b 0
