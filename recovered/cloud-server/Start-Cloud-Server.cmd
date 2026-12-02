@echo off
setlocal EnableExtensions
chcp 65001 >nul
title OpenCode Cloud Server
pushd "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [错误] 未找到 node，请先安装 Node.js 20 或更高版本。
  pause
  exit /b 1
)

echo 正在启动 OpenCode Cloud Server...
node "%~dp0server.cjs" %*
set "EC=%ERRORLEVEL%"
popd
if not "%EC%"=="0" pause
exit /b %EC%
