@echo off
rem Starts the bronchoscopy simulator: a web server in this folder, then your browser.
rem Close this window (or press Ctrl+C) to stop the server.
setlocal
rem Note this file's folder before changing folder. When another file calls this one by a relative path in
rem quotes, cmd works %~dp0 out again from the new folder after a cd and gets it wrong (...\sim\sim\serve.py).
set "SIMDIR=%~dp0"
cd /d "%SIMDIR%"

set PORT=8000
if not "%~1"=="" set PORT=%~1

if not exist "index.html" (
  echo index.html is not in this folder. Keep this file in the sim folder.
  pause
  exit /b 1
)

set PY=
where py >nul 2>nul && set PY=py
if "%PY%"=="" where python >nul 2>nul && set PY=python
if "%PY%"=="" (
  echo Python was not found. Install it from https://www.python.org/downloads/ and tick "Add python.exe to PATH".
  pause
  exit /b 1
)

title Carinav simulator server
%PY% "%SIMDIR%serve.py" %PORT%
if errorlevel 1 pause
endlocal
