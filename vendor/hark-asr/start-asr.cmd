@echo off
rem OpenCode bundled local speech recognition (faster-whisper), started hidden by hark-asr.vbs.
rem Python and packages come from the uv bundled with OpenCode; the model downloads once into
rem %LOCALAPPDATA%\OpenCode\hark-asr. Set HARK_ASR_DIR to use a separately installed service instead.
setlocal
chcp 65001 >nul
set "HERE=%~dp0"
if not defined HARK_ASR_HOME set "HARK_ASR_HOME=%LOCALAPPDATA%\OpenCode\hark-asr"
if not exist "%HARK_ASR_HOME%" mkdir "%HARK_ASR_HOME%"
if not defined HARK_ASR_PORT set "HARK_ASR_PORT=8765"
set "LOG=%HARK_ASR_HOME%\asr.log"
set "PYTHONIOENCODING=utf-8"
set "HF_HUB_DISABLE_XET=1"
rem Large CUDA wheels over slow links: long timeouts and many retries.
if not defined UV_HTTP_TIMEOUT set "UV_HTTP_TIMEOUT=600"
if not defined UV_HTTP_RETRIES set "UV_HTTP_RETRIES=10"
set "UV=%HERE%..\bin\uv.exe"
if not exist "%UV%" set "UV=uv"
set "PKGS=--with faster-whisper==1.2.1 --with fastapi==0.165.0 --with uvicorn==0.54.0 --with python-multipart==0.0.34 --with numpy==2.4.6 --with PyAudioWPatch==0.2.12.9"
set "GPU="
if exist "%SystemRoot%\System32\nvidia-smi.exe" set "GPU=--with nvidia-cublas-cu12==12.9.2.10 --with nvidia-cudnn-cu12==9.28.1.4"
set "MIRROR=--default-index https://pypi.tuna.tsinghua.edu.cn/simple"
rem Attempts: a mainland mirror (big CUDA wheels often drop from PyPI here), then PyPI;
rem without the NVIDIA libraries as a last resort (CPU works, slower).
call :run "%MIRROR%" "%GPU%" && exit /b 0
call :run "" "%GPU%" && exit /b 0
if defined GPU call :run "%MIRROR%" "" && exit /b 0
if defined GPU call :run "" "" && exit /b 0
>> "%LOG%" echo [%date% %time%] hark-asr could not start; see the errors above.
exit /b 1

:run
>> "%LOG%" echo [%date% %time%] starting bundled hark-asr (index: %~1) (gpu libs: %~2)
del "%HARK_ASR_HOME%\.started" >nul 2>&1
"%UV%" run --no-project --python 3.11 %~1 %PKGS% %~2 python "%HERE%hark_asr_server.py" >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
rem A server that ran and stopped (port taken, closed) is not retried; only failed preparations are.
if exist "%HARK_ASR_HOME%\.started" exit /b 0
exit /b %RC%
