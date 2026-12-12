@echo off
rem ============================================================
rem  FindIT local preview
rem ============================================================
rem  Uses Python's built-in web server. Nothing needs to be
rem  installed with pip.
rem
rem  Open http://localhost:9000/ after the message appears.
rem  Press Ctrl+C in this window to stop the server.
rem ============================================================

cd /d "%~dp0"
set "PORT=9000"
title FindIT preview

echo.
echo  Starting a local FindIT preview...
echo  Address: http://localhost:%PORT%/
echo.

netstat -ano | findstr ":%PORT%" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo  A server is already running on port %PORT%.
  echo  Opening the page in your browser...
  start "" "http://localhost:%PORT%/"
  exit /b
)

python --version >nul 2>nul
if not errorlevel 1 (
  start "" "http://localhost:%PORT%/"
  python -m http.server %PORT% --bind 0.0.0.0
  exit /b
)

py -3 --version >nul 2>nul
if not errorlevel 1 (
  start "" "http://localhost:%PORT%/"
  py -3 -m http.server %PORT% --bind 0.0.0.0
  exit /b
)

echo  Python was not found on this computer.
echo.
echo  You can still open the live GitHub Pages site with start.bat.
echo  To preview locally, install Python from https://python.org
echo  and run preview.bat again.
echo.
pause
