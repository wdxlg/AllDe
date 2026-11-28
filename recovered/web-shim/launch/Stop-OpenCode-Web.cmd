@echo off
setlocal
set "SHIM=%~dp0web-shim\server.cjs"
if not exist "%SHIM%" set "SHIM=%~dp0..\server.cjs"
node "%SHIM%" --stop %*
endlocal
