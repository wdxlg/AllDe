@echo off
setlocal EnableExtensions
chcp 65001 >nul
pushd "%~dp0"
node "%~dp0server.cjs" --stop %*
popd
exit /b %ERRORLEVEL%
