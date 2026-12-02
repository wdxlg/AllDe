@echo off
chcp 65001 >nul
echo [OpenCode] 从 %~dp0opencode 同步更新到运行版…
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" "%~dp0scripts\apply-live-update.cjs" --source "%~dp0opencode" --target "E:\opencode" %*
) else if exist "%~dp0opencode\OpenCode.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%~dp0opencode\OpenCode.exe" "%~dp0scripts\apply-live-update.cjs" --source "%~dp0opencode" --target "E:\opencode" %*
) else (
  node "%~dp0scripts\apply-live-update.cjs" --source "%~dp0opencode" --target "E:\opencode" %*
)
if errorlevel 1 pause
