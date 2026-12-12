@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  call "%~dp0install.bat"
  if errorlevel 1 exit /b 1
)

if not exist "node_modules" (
  call "%~dp0install.bat"
  if errorlevel 1 exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1"
exit /b 0
