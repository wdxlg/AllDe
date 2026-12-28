@echo off
setlocal
set PYTHONDONTWRITEBYTECODE=1
set PYTHONIOENCODING=utf-8
if defined INFO_COLLECTOR_PYTHON if exist "%INFO_COLLECTOR_PYTHON%" (
    set "PY=%INFO_COLLECTOR_PYTHON%"
    goto run
)
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" (
    set "PY=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
    goto run
)
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
    set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
    goto run
)
where python >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    set "PY=python"
    goto run
)
echo {"status":"error","error":"未找到 Python，请安装 Python 3.9+ 或设置 INFO_COLLECTOR_PYTHON"}
exit /b 1
:run
"%PY%" "%~dp0info_cli.py" %*
