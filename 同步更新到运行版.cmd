@echo off
chcp 65001 >nul
echo [OpenCode] 准备源码新版；仅当目标已退出时应用。不会关闭、重启或启动任何目标实例。
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" "%~dp0scripts\sync-external-runtime.cjs" --apply-when-idle %*
) else if exist "%~dp0opencode\OpenCode.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%~dp0opencode\OpenCode.exe" "%~dp0scripts\sync-external-runtime.cjs" --apply-when-idle %*
) else (
  node "%~dp0scripts\sync-external-runtime.cjs" --apply-when-idle %*
)
if errorlevel 1 pause
