@echo off
setlocal
title LEDERG NET - Windows Resource Agent
set "ROOT=%LOCALAPPDATA%\LEDERG\NET-Agent"
set "PS1=%ROOT%\LEDERG-NET-AGENT.ps1"
if not exist "%ROOT%" mkdir "%ROOT%"
where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo PowerShell is required on this Windows device.
  pause
  exit /b 1
)
echo.
echo  LEDERG NET - WINDOWS RESOURCE AGENT
echo  Downloading the signed-by-HTTPS agent source...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'https://lederg-net.cc.cd/LEDERG-NET-AGENT.ps1' -OutFile '%PS1%' -TimeoutSec 30 } catch { Write-Error $_; exit 1 }"
if errorlevel 1 (
  echo Could not download the LEDERG NET agent.
  pause
  exit /b 2
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
pause
