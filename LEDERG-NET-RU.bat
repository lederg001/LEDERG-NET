@echo off
setlocal EnableExtensions
chcp 65001 >nul
title LEDERG NET - RU CONNECT
set "REGKEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings"
set "BASE=%LOCALAPPDATA%\LEDERG\NET-RU"
set "PAC=%BASE%\lederg-net.pac"
set "STATE=%BASE%\proxy-backup.json"
set "PROXY=176.111.37.5:39811"
set "ROUTE=DIRECT; PROXY %PROXY%"
set "DIRECT_OK=0"
set "PROXY_OK=not-tested"
set "LAST_ROUTE="

if /I "%~1"=="off" goto disable
if /I "%~1"=="remove" goto disable

echo.
echo  ============================================
echo        LEDERG NET - RU CONNECT
echo  ============================================
echo.
echo  1. Включить умный маршрут LEDERG NET
echo  2. Отключить настройку LEDERG NET
echo  3. Выход
echo.
choice /C 123 /N /M "Выбери действие: "
if errorlevel 3 goto end
if errorlevel 2 goto disable
if errorlevel 1 goto enable

:enable
if not exist "%BASE%" mkdir "%BASE%" >nul 2>&1
if exist "%STATE%" (
  for /f "usebackq delims=" %%R in (`powershell -NoProfile -Command "$s=Get-Content -Raw -LiteralPath '%STATE%' | ConvertFrom-Json; $s.route"`) do set "LAST_ROUTE=%%R"
)
if not "%LAST_ROUTE%"=="" echo [INFO] Предыдущий маршрут: %LAST_ROUTE%

echo.
echo Проверяем прямой доступ к LEDERG NET и CORE...
set "DIRECT_OK=1"
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://lederg-net.cc.cd/"
if errorlevel 1 set "DIRECT_OK=0"
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://lederg-core.lederg.workers.dev/health"
if errorlevel 1 set "DIRECT_OK=0"
if "%DIRECT_OK%"=="0" (
  echo [WARN] Один из прямых маршрутов недоступен. Проверяем прокси для обоих адресов...
  set "PROXY_OK=1"
  curl.exe --proxy "http://%PROXY%" -fsS -L --connect-timeout 5 --max-time 12 -o NUL "https://lederg-net.cc.cd/"
  if errorlevel 1 set "PROXY_OK=0"
  curl.exe --proxy "http://%PROXY%" -fsS -L --connect-timeout 5 --max-time 12 -o NUL "https://lederg-core.lederg.workers.dev/health"
  if errorlevel 1 set "PROXY_OK=0"
  if "%PROXY_OK%"=="1" (
    echo [OK] Оба адреса LEDERG доступны через прокси.
  ) else (
    echo [WARN] Прокси не прошёл обе проверки. Маршрут сохранён с резервом DIRECT.
  )
) else (
  echo [OK] Прямой доступ к LEDERG NET и CORE работает.
)

if "%DIRECT_OK%"=="1" (
  set "ROUTE=DIRECT; PROXY %PROXY%"
) else (
  set "ROUTE=PROXY %PROXY%; DIRECT"
)

(
  echo function FindProxyForURL(url, host) {
  echo   var led = ["lederg-net.cc.cd", "ledmail.cc.cd", "lederg-core.lederg.workers.dev"];
  echo   for (var i = 0; i ^< led.length; i++) {
  echo     if (host === led[i] ^|^| dnsDomainIs(host, "." + led[i])) {
  echo       return "%ROUTE%";
  echo     }
  echo   }
  echo   return "DIRECT";
  echo }
) > "%PAC%"
if not exist "%PAC%" (
  echo [ERROR] Не удалось создать PAC-файл.
  pause
  goto end
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$state=[pscustomobject]@{direct=$env:DIRECT_OK;proxy=$env:PROXY_OK;route=$env:ROUTE;proxyAddress=$env:PROXY};$state|ConvertTo-Json|Set-Content -LiteralPath $env:STATE -Encoding UTF8" >nul

set "PAC_URL=file:///%PAC:\=/%"
reg add "%REGKEY%" /v AutoConfigURL /t REG_SZ /d "%PAC_URL%" /f >nul
if errorlevel 1 (
  echo [ERROR] Не удалось записать настройку Windows.
  pause
  goto end
)
reg add "%REGKEY%" /v AutoDetect /t REG_DWORD /d 0 /f >nul
reg add "%REGKEY%" /v ProxyEnable /t REG_DWORD /d 0 /f >nul

echo.
echo [OK] PAC-маршрут включён только для LEDERG NET, LEDERG MAIL и LEDERG CORE.
echo [INFO] Выбран маршрут: %ROUTE%
echo [INFO] Остальные сайты остаются на прямом соединении.
echo [INFO] Состояние сохранено: "%STATE%".
echo.
echo Закрой и заново открой браузер, если настройки не применились сразу.
echo Настройка действует для программ, использующих системный PAC-прокси Windows.
pause
goto end

:disable
reg delete "%REGKEY%" /v AutoConfigURL /f >nul 2>&1
reg add "%REGKEY%" /v ProxyEnable /t REG_DWORD /d 0 /f >nul
echo.
echo [OK] Автоматическая маршрутизация LEDERG NET отключена.
echo PAC-файл и диагностический файл оставлены в "%BASE%".
pause
goto end

:end
endlocal
