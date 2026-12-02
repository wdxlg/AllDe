@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title OpenCode - 打包到 opencode 目录
pushd "%~dp0"
if errorlevel 1 goto workdir_error

echo ============================================================
echo OpenCode - 编译、校验并打包到 %~dp0opencode
echo.

where node >nul 2>&1
if errorlevel 1 goto missing_node
node -e "if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Node.js 22 or newer is required.'); process.exit(1); }"
if errorlevel 1 goto missing_node
if not exist "scripts\update.cjs" goto missing_script
if not exist "toolchain\node_modules\esbuild\package.json" goto missing_compiler

node "scripts\update.cjs"
set "BUILD_EXIT=%ERRORLEVEL%"
if not "%BUILD_EXIT%"=="0" goto build_failed

echo.
echo [成功] 已完成编译、校验并打包到 %~dp0opencode
goto finish

:build_failed
echo.
echo [未完成] 构建或打包失败，退出码：%BUILD_EXIT%
goto finish

:missing_node
set "BUILD_EXIT=1"
echo [缺少依赖] 请先准备 Node.js 22 或更高版本，并确保 node 位于 PATH。
goto finish

:missing_compiler
set "BUILD_EXIT=1"
echo [缺少依赖] toolchain\node_modules\esbuild 不存在。
goto finish

:missing_script
set "BUILD_EXIT=1"
echo [文件缺失] scripts\update.cjs 不存在。
goto finish

:finish
popd
echo.
pause
endlocal & exit /b %BUILD_EXIT%

:workdir_error
echo [无法进入源码目录]
pause
endlocal & exit /b 1
