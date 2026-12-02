@echo off
setlocal EnableExtensions
chcp 65001 >nul
title OpenCode - 导出云服务器部署包
pushd "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未找到 node，请先安装 Node.js 22+。
  pause
  exit /b 1
)

node "%~dp0scripts\export-cloud-server.cjs" %*
set "EC=%ERRORLEVEL%"
popd
echo.
pause
exit /b %EC%
