@echo off
setlocal
title LEDERG NET - RU CONNECT
set "LED_NET_RU_DIR=%LOCALAPPDATA%\LEDERG\NET-RU"
set "LED_NET_RU_SCRIPT=%LED_NET_RU_DIR%\LEDERG-NET-RU.ps1"
set "LED_NET_RU_URL=https://lederg-net.cc.cd/LEDERG-NET-RU.ps1"
set "LED_NET_RU_ACTION=%~1"

if not exist "%LED_NET_RU_DIR%" mkdir "%LED_NET_RU_DIR%" >nul 2>&1

echo.
echo ==============================================
echo          LEDERG NET - RU CONNECT
echo ==============================================
echo.
echo Downloading the latest route manager...

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri $env:LED_NET_RU_URL -OutFile $env:LED_NET_RU_SCRIPT; if (-not (Test-Path -LiteralPath $env:LED_NET_RU_SCRIPT)) { throw 'Route manager download failed.' }; if ($env:LED_NET_RU_ACTION) { & $env:LED_NET_RU_SCRIPT $env:LED_NET_RU_ACTION } else { & $env:LED_NET_RU_SCRIPT }; if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE } } catch { Write-Host ('[ERROR] ' + $_.Exception.Message); exit 1 }"

if errorlevel 1 (
  echo.
  echo [ERROR] LEDERG NET route manager failed.
  echo Check your internet connection and run this file again.
  pause
)

endlocal
