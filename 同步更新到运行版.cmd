@echo off
chcp 65001 >nul
echo [OpenCode] 正在无损校验并将最新构建产物 ^<源码^>\opencode 增量同步至 E:\opencode 后无缝重启…
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" "%~dp0scripts\sync-external-runtime.cjs" --relaunch %*
) else if exist "%~dp0opencode\OpenCode.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%~dp0opencode\OpenCode.exe" "%~dp0scripts\sync-external-runtime.cjs" --relaunch %*
) else (
  node "%~dp0scripts\sync-external-runtime.cjs" --relaunch %*
)
if errorlevel 1 pause
