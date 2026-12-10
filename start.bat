@echo off
chcp 65001 >nul
echo Starting Zoom Montage Studio...
start "ZoomMontage-Backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\python.exe main.py"
timeout /t 2 /nobreak >nul
start "ZoomMontage-Frontend" cmd /k "cd /d %~dp0 && pnpm dev:web"
timeout /t 2 /nobreak >nul
start http://localhost:5173
echo Studio launched at http://localhost:5173
