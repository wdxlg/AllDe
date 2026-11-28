@echo off
setlocal
rem OpenCode web: the desktop workbench in a browser tab (default http://localhost:8750/, this PC only).
rem Extra options are passed to web-shim\server.cjs, e.g. remote access over HTTPS:
rem   Start-OpenCode-Web.cmd --host 0.0.0.0 --allow-remote --https self-signed
rem Settings: data\web-shim\web-shim.json. Stop: Stop-OpenCode-Web.cmd (or close the "OpenCode Web" window).
set "SHIM=%~dp0web-shim\server.cjs"
if not exist "%SHIM%" set "SHIM=%~dp0..\server.cjs"
where node >nul 2>nul || (echo OpenCode Web needs Node.js 22.5 or newer on PATH: https://nodejs.org/ & pause & exit /b 1)
rem --open: the server opens the browser as soon as it listens (right away when it is already running)
start "OpenCode Web" /min node "%SHIM%" --open %*
endlocal
