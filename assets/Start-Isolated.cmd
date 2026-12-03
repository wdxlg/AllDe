@echo off
setlocal
rem User-initiated launch: an active instance is left alone. Apply the queued package only while offline.
if not defined ALLDE_PENDING_APPLIED if exist "%~dp0..\.pending-update.json" if exist "%~dp0..\scripts\apply-pending-update.cmd" (
  set "ALLDE_PENDING_APPLIED=1"
  call "%~dp0..\scripts\apply-pending-update.cmd"
  if errorlevel 1 exit /b 1
  call "%~f0" %*
  exit /b
)
set "ALLDE_PENDING_APPLIED="
set "ELECTRON_RUN_AS_NODE="
set "VSCODE_IPC_HOOK_CLI="
rem Launched from an AllDe terminal, VSCODE_IPC_HOOK etc. are inherited and the launch is handed to the running instance; clear them.
set "VSCODE_IPC_HOOK="
set "VSCODE_IPC_HOOK_EXTHOST="
set "VSCODE_PID="
set "VSCODE_CWD="
set "VSCODE_NLS_CONFIG="
set "VSCODE_HANDLES_UNCAUGHT_ERRORS="
set "VSCODE_ESM_ENTRYPOINT="
set "VSCODE_CODE_CACHE_PATH="
set "VSCODE_CRASH_REPORTER_PROCESS_TYPE="
set "VSCODE_L10N_BUNDLE_LOCATION="
rem Ordinary profile is local; rules/collaboration remain in the original user's shared store.
rem Capture before redirecting LOCALAPPDATA. An explicit stable shared-store override is preserved.
if not defined ALLDE_SHARED_LOCALAPPDATA set "ALLDE_SHARED_LOCALAPPDATA=%LOCALAPPDATA%"
if not defined ALLDE_SHARED_LOCALAPPDATA exit /b 1
if not defined ALLDE_AUTOMATION_HOME set "ALLDE_AUTOMATION_HOME=%ALLDE_SHARED_LOCALAPPDATA%\AllDe\shared-automation"
set "VSCODE_PORTABLE=%~dp0.recovery-profile"
set "USERPROFILE=%VSCODE_PORTABLE%\home"
set "HOME=%USERPROFILE%"
set "APPDATA=%VSCODE_PORTABLE%\roaming"
set "LOCALAPPDATA=%VSCODE_PORTABLE%\local"
rem Existing .recovery-profile\automation is preserved; it is not silently merged or deleted.
for %%D in ("%USERPROFILE%" "%APPDATA%" "%LOCALAPPDATA%" "%VSCODE_PORTABLE%\user-data\User" "%VSCODE_PORTABLE%\extensions") do if not exist "%%~D" mkdir "%%~D"
if not exist "%VSCODE_PORTABLE%\user-data\User\settings.json" echo {"telemetry.telemetryLevel":"off","update.mode":"none","extensions.autoUpdate":false,"extensions.autoCheckUpdates":false,"allde.bridge.persistentMode":false}>"%VSCODE_PORTABLE%\user-data\User\settings.json"
start "" "%~dp0AllDe.exe" --new-window --user-data-dir "%VSCODE_PORTABLE%\user-data" --extensions-dir "%VSCODE_PORTABLE%\extensions"
endlocal
