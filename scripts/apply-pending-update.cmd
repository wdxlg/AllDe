@echo off
rem Apply the pinned package only if the target is verified idle. Do not start over an active transaction.
setlocal
set "OC_ROOT=%~dp0.."
if not exist "%OC_ROOT%\.pending-update.json" exit /b 0
set "OC_NODE="
for /f "delims=" %%N in ('where node 2^>nul') do if not defined OC_NODE set "OC_NODE=%%N"
if not defined OC_NODE if exist "%ProgramFiles%\nodejs\node.exe" set "OC_NODE=%ProgramFiles%\nodejs\node.exe"
if not defined OC_NODE (
  echo [OpenCode] A staged update is waiting but node.exe was not found; starting the current version.
  exit /b 0
)
set "ELECTRON_RUN_AS_NODE="
"%OC_NODE%" "%~dp0apply-pending-update.cjs"
set "OC_APPLY_RESULT=%ERRORLEVEL%"
endlocal & exit /b %OC_APPLY_RESULT%
