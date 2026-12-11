@echo off
setlocal
chcp 65001 >nul
title LEDERG NET ACCELERATION
set "LED_NET_ACCEL_DIR=%LOCALAPPDATA%\LEDERG\NET-ACCELERATION"
set "LED_NET_ACCEL_SCRIPT=%LED_NET_ACCEL_DIR%\LEDERG-NET-ACCELERATION.ps1"
set "LED_NET_ACCEL_URL=https://lederg-net.cc.cd/LEDERG-NET-ACCELERATION.ps1"
set "LED_NET_ACCEL_GITHUB=https://raw.githubusercontent.com/lederg001/LEDERG-NET/main/LEDERG-NET-ACCELERATION.ps1"
set "LED_NET_ACCEL_PROXY=http://176.111.37.5:39811"
set "LED_NET_ACCEL_ACTION=%~1"

echo.
echo ==============================================
echo          LEDERG NET ACCELERATION
echo ==============================================
echo.
choice /C UER /N /M "Choose language / Мова / Язык [U/E/R]: "
if errorlevel 3 goto lang_ru
if errorlevel 2 goto lang_en
goto lang_uk

:lang_uk
set "LED_NET_ACCEL_LANG=uk"
goto launch

:lang_en
set "LED_NET_ACCEL_LANG=en"
goto launch

:lang_ru
set "LED_NET_ACCEL_LANG=ru"
goto launch

:launch
if not exist "%LED_NET_ACCEL_DIR%" mkdir "%LED_NET_ACCEL_DIR%" >nul 2>&1
echo.
echo Loading LEDERG NET Acceleration...

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $urls=@($env:LED_NET_ACCEL_GITHUB,$env:LED_NET_ACCEL_URL); $ok=$false; foreach($u in $urls) { foreach($useProxy in @($true,$false)) { try { Remove-Item -LiteralPath $env:LED_NET_ACCEL_SCRIPT -Force -ErrorAction SilentlyContinue; $p=@{Uri=$u;OutFile=$env:LED_NET_ACCEL_SCRIPT;TimeoutSec=12;UseBasicParsing=$true;ErrorAction='Stop'}; if($useProxy){$p.Proxy=$env:LED_NET_ACCEL_PROXY}; Invoke-WebRequest @p; if((Get-Item -LiteralPath $env:LED_NET_ACCEL_SCRIPT).Length -gt 12000){$ok=$true;break} } catch {} }; if($ok){break} }; if(-not $ok){throw 'Could not download the acceleration manager. Check the proxy and internet connection.'}; $a=@('-Language',$env:LED_NET_ACCEL_LANG); if($env:LED_NET_ACCEL_ACTION){$a+=@('-Action',$env:LED_NET_ACCEL_ACTION)}; & $env:LED_NET_ACCEL_SCRIPT @a; if($LASTEXITCODE -and $LASTEXITCODE -ne 0){exit $LASTEXITCODE} } catch { Write-Host ('[ERROR] '+$_.Exception.Message); exit 1 }"

if errorlevel 1 (
  echo.
  echo [ERROR] LEDERG NET Acceleration could not start.
  echo Check your connection and launch this file again.
  pause
)

endlocal
