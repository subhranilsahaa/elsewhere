@echo off
setlocal
title Elsewhere Laptop Connector
echo.
echo   ELSEWHERE - Laptop Connector
echo.
set "VENV=%LOCALAPPDATA%\Elsewhere\connector-env"
if exist "%VENV%\Scripts\python.exe" goto dependencies
where py >nul 2>nul
if errorlevel 1 goto try_python
py -3 --version >nul 2>nul
if errorlevel 1 goto try_python
py -3 -m venv "%VENV%"
goto check_env
:try_python
where python >nul 2>nul
if errorlevel 1 goto no_python
python --version >nul 2>nul
if errorlevel 1 goto no_python
python -m venv "%VENV%"
:check_env
if not exist "%VENV%\Scripts\python.exe" goto failed
:dependencies
"%VENV%\Scripts\python.exe" -c "import websocket" >nul 2>nul
if not errorlevel 1 goto run
echo First run: install the connector's small WebSocket dependency?
choice /C YN /N /M "Install now [Y/N]? "
if errorlevel 2 goto end
"%VENV%\Scripts\python.exe" -m pip install -r "%~dp0requirements.txt"
if errorlevel 1 goto failed
:run
"%VENV%\Scripts\python.exe" "%~dp0bridge.py" %*
goto end
:no_python
echo Python 3 is required. Install it from python.org, then open this launcher again.
choice /C YN /N /M "Open the Python download page [Y/N]? "
if errorlevel 2 goto end
start "" "https://www.python.org/downloads/windows/"
goto end
:failed
echo Setup failed. Check your internet connection and Python installation, then retry.
:end
echo.
pause
