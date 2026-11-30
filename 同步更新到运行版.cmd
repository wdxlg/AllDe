@echo off
chcp 65001 >nul
echo [OpenCode] 正在将最新构建产物 <源码>\opencode 增量同步至 E:\opencode 并无缝重启…
node "%~dp0scripts\sync-external-runtime.cjs" --relaunch %*
if errorlevel 1 pause
