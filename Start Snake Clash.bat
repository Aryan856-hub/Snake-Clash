@echo off
setlocal
title Snake Clash - Local Server
cd /d "%~dp0"

set "PORT=8000"
if not "%~1"=="" set "PORT=%~1"

rem Prefer the Windows Python launcher, fall back to python on PATH.
set "PY=python"
where py >nul 2>nul && set "PY=py -3"

%PY% --version >nul 2>nul
if errorlevel 1 (
  echo.
  echo Python 3 was not found on this PC.
  echo Install Python from https://www.python.org/downloads/ and run this file again,
  echo or serve this folder with any other static web server on port %PORT%.
  echo.
  pause
  exit /b 1
)

rem Already running? Then just open the browser.
netstat -ano -p tcp | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo Snake Clash is already being served on port %PORT%. Opening the game...
  if not defined SC_NO_BROWSER start "" "http://localhost:%PORT%/index.html"
  exit /b 0
)

echo.
echo   SNAKE CLASH is starting at http://localhost:%PORT%/
echo   Keep this window OPEN while you play. Close it to stop the server.
echo.
if not defined SC_NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1500; Start-Process 'http://localhost:%PORT%/index.html'"
%PY% -m http.server %PORT% --bind 127.0.0.1
echo.
echo Server stopped.
pause
