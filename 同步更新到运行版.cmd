@echo off
chcp 65001 >nul
echo [AllDe] 从 %~dp0allde 同步更新到运行版…
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" "%~dp0scripts\apply-live-update.cjs" --source "%~dp0allde" --target "E:\allde" %*
) else if exist "%~dp0allde\AllDe.exe" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%~dp0allde\AllDe.exe" "%~dp0scripts\apply-live-update.cjs" --source "%~dp0allde" --target "E:\allde" %*
) else (
  node "%~dp0scripts\apply-live-update.cjs" --source "%~dp0allde" --target "E:\allde" %*
)
if errorlevel 1 pause
