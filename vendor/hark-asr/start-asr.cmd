@echo off
rem AllDe Voice Engine v2 (SenseVoiceSmall + Silero Neural VAD + Edge Neural Streaming TTS), started hidden by hark-asr.vbs.
setlocal
chcp 65001 >nul
set "HERE=%~dp0"
set "LOG_DIR=%HARK_ASR_HOME%"
if not defined LOG_DIR (
  if exist "%APPDATA%\AllDe\data-location.json" (
    for /f "usebackq delims=" %%D in (`powershell -NoProfile -Command "try { $j = Get-Content -LiteralPath ($env:APPDATA + '\AllDe\data-location.json') -Raw | ConvertFrom-Json; if ($j.dataRoot -and (Test-Path -LiteralPath $j.dataRoot)) { Join-Path $j.dataRoot 'hark-asr' } } catch {}"`) do set "LOG_DIR=%%D"
  )
)
if not defined LOG_DIR set "LOG_DIR=%LOCALAPPDATA%\AllDe\hark-asr"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
set "HARK_ASR_HOME=%LOG_DIR%"
if not defined HARK_ASR_PORT set "HARK_ASR_PORT=8765"
set "LOG=%LOG_DIR%\asr.log"
set "PYTHONIOENCODING=utf-8"
set "HF_HUB_DISABLE_XET=1"
if not defined UV_HTTP_TIMEOUT set "UV_HTTP_TIMEOUT=300"
if not defined UV_HTTP_RETRIES set "UV_HTTP_RETRIES=8"
set "UV=%HERE%..\bin\uv.exe"
if not exist "%UV%" set "UV=uv"

set "VENV_DIR=%LOG_DIR%\venv"
set "VENV_PY=%VENV_DIR%\Scripts\python.exe"
set "VENV_STAMP=%VENV_DIR%\.allde-voice-v2.ok"
set "REQ_LIST=sherpa-onnx==2.0.4 edge-tts==7.4.2 av==18.1.1 fastapi==0.165.0 uvicorn==0.54.0 python-multipart==0.0.34 numpy==2.4.6 PyAudioWPatch==0.2.12.9"
set "PKGS=--with sherpa-onnx==2.0.4 --with edge-tts==7.4.2 --with av==18.1.1 --with fastapi==0.165.0 --with uvicorn==0.54.0 --with python-multipart==0.0.34 --with numpy==2.4.6 --with PyAudioWPatch==0.2.12.9"
set "MIRROR=--default-index https://pypi.tuna.tsinghua.edu.cn/simple"

rem Fast path (~80ms): launch directly from persistent local venv without uv resolver overhead.
if exist "%VENV_PY%" if exist "%VENV_STAMP%" (
  call :run_venv && exit /b 0
)

rem One-time persistent venv provisioning (Tsinghua mirror first, then default PyPI).
call :prepare_venv "%MIRROR%" && call :run_venv && exit /b 0
call :prepare_venv "" && call :run_venv && exit /b 0

rem Fallback: ephemeral uv run if venv creation was blocked.
call :run_uv "%MIRROR%" && exit /b 0
call :run_uv "" && exit /b 0
>> "%LOG%" echo [%date% %time%] allde-voice v2 could not start; see the errors above.
exit /b 1

:prepare_venv
>> "%LOG%" echo [%date% %time%] preparing persistent venv for allde-voice v2 (index: %~1)
del "%VENV_STAMP%" >nul 2>&1
if not exist "%VENV_PY%" (
  "%UV%" venv --python 3.11 "%VENV_DIR%" >> "%LOG%" 2>&1
  if errorlevel 1 exit /b 1
)
"%UV%" pip install --python "%VENV_PY%" %~1 %REQ_LIST% >> "%LOG%" 2>&1
if errorlevel 1 exit /b 1
> "%VENV_STAMP%" echo v2
exit /b 0

:run_venv
>> "%LOG%" echo [%date% %time%] starting allde-voice v2 (fast-venv)
del "%LOG_DIR%\.started" >nul 2>&1
"%VENV_PY%" "%HERE%hark_asr_server.py" >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
if exist "%LOG_DIR%\.started" exit /b 0
del "%VENV_STAMP%" >nul 2>&1
exit /b %RC%

:run_uv
>> "%LOG%" echo [%date% %time%] starting allde-voice v2 (uv-fallback index: %~1)
del "%LOG_DIR%\.started" >nul 2>&1
"%UV%" run --no-project --python 3.11 %~1 %PKGS% python "%HERE%hark_asr_server.py" >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
if exist "%LOG_DIR%\.started" exit /b 0
exit /b %RC%
