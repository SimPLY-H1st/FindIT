@echo off
rem ============================================================
rem  FindIT launcher
rem ============================================================
rem  Change the address below to your own GitHub Pages link.
rem  Example: https://ananya.github.io/FindIT-Website/
rem ============================================================

set "SITE=https://YOUR-USERNAME.github.io/FindIT-Website/"

if "%SITE%"=="https://YOUR-USERNAME.github.io/FindIT-Website/" (
  echo.
  echo  The live site address has not been set yet.
  echo.
  echo  Open start.bat in Notepad and replace YOUR-USERNAME
  echo  with your GitHub username. Then save the file.
  echo.
  echo  For now this will open a local preview instead.
  echo.
  call "%~dp0preview.bat"
  exit /b
)

start "" "%SITE%"
exit /b
