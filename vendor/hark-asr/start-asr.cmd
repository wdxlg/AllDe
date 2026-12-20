@echo off
rem AllDe Voice Engine v2 (SenseVoiceSmall + Silero Neural VAD + Edge Neural Streaming TTS), started hidden by hark-asr.vbs.
setlocal
chcp 65001 >nul
set "HERE=%~dp0"
set "LOG_DIR=%HARK_ASR_HOME%"
if not defined LOG_DIR set "LOG_DIR=%LOCALAPPDATA%\AllDe\hark-asr"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
if not defined HARK_ASR_PORT set "HARK_ASR_PORT=8765"
set "LOG=%LOG_DIR%\asr.log"
set "PYTHONIOENCODING=utf-8"
set "HF_HUB_DISABLE_XET=1"
if not defined UV_HTTP_TIMEOUT set "UV_HTTP_TIMEOUT=300"
if not defined UV_HTTP_RETRIES set "UV_HTTP_RETRIES=8"
set "UV=%HERE%..\bin\uv.exe"
if not exist "%UV%" set "UV=uv"
set "PKGS=--with sherpa-onnx==2.0.4 --with edge-tts==7.4.2 --with av==18.1.1 --with fastapi==0.165.0 --with uvicorn==0.54.0 --with python-multipart==0.0.34 --with numpy==2.4.6 --with PyAudioWPatch==0.2.12.9"
set "MIRROR=--default-index https://pypi.tuna.tsinghua.edu.cn/simple"

call :run "%MIRROR%" && exit /b 0
call :run "" && exit /b 0
>> "%LOG%" echo [%date% %time%] allde-voice v2 could not start; see the errors above.
exit /b 1

:run
>> "%LOG%" echo [%date% %time%] starting allde-voice v2 (index: %~1)
del "%LOG_DIR%\.started" >nul 2>&1
"%UV%" run --no-project --python 3.11 %~1 %PKGS% python "%HERE%hark_asr_server.py" >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
if exist "%LOG_DIR%\.started" exit /b 0
exit /b %RC%
