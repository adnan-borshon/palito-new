@echo off
setlocal
title Palito - Launcher
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-palito.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo Palito launcher exited with error code %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%
