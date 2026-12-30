@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js 18+，请先安装 https://nodejs.org/ 后重新运行本脚本。
  pause
  exit /b 1
)
node scripts\install-local.mjs
if errorlevel 1 (
  echo 安装失败，请查看上方错误信息。
  pause
  exit /b 1
)
echo.
echo 安装完成：请完全退出并重启 WorkBuddy 桌面版，左侧导航即可看到「三尺讲台」。
pause
