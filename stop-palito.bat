@echo off
setlocal
title Palito - Stop All Services
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-palito.ps1" %*
echo.
pause
exit /b %ERRORLEVEL%
