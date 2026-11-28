@echo off
setlocal
chcp 65001 >nul
title OpenCode 导出分发版
pushd "%~dp0"
echo 导出 opencode 运行版为可分发的副本（不含你的账号、密钥、聊天记录、日志）。
echo 默认导出到源码目录旁的 OpenCode-分发版-日期 文件夹；可加参数 --out 目标文件夹 --verify
echo.
node "scripts\export-distribution.cjs" %*
set "EXIT=%ERRORLEVEL%"
echo.
if "%EXIT%"=="0" (echo [成功] 已导出。) else (echo [失败] 退出码 %EXIT%)
popd
pause
endlocal ^& exit /b %EXIT%
