@echo off
setlocal EnableExtensions
chcp 65001 >nul
title LEDERG NET - RU CONNECT
set "REGKEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings"
set "BASE=%LOCALAPPDATA%\LEDERG\NET-RU"
set "PAC=%BASE%\lederg-net.pac"
set "PROXY=176.111.37.5:39811"

if /I "%~1"=="off" goto disable
if /I "%~1"=="remove" goto disable

echo.
echo  ============================================
echo        LEDERG NET - RU CONNECT
echo  ============================================
echo.
echo  1. Включить прямой маршрут с резервным HTTP-прокси
echo  2. Отключить настройку LEDERG NET
echo  3. Выход
echo.
choice /C 123 /N /M "Выбери действие: "
if errorlevel 3 goto end
if errorlevel 2 goto disable
if errorlevel 1 goto enable

:enable
if not exist "%BASE%" mkdir "%BASE%" >nul 2>&1
(
  echo function FindProxyForURL(url, host) {
  echo   var led = ["lederg-net.cc.cd", "ledmail.cc.cd", "lederg-core.lederg.workers.dev"];
  echo   for (var i = 0; i ^< led.length; i++) {
  echo     if (host === led[i] ^|^| dnsDomainIs(host, "." + led[i])) {
  echo       return "DIRECT; PROXY %PROXY%";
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
echo [OK] PAC-маршрут включён для LEDERG NET и LEDERG MAIL.
echo [INFO] Сначала используется прямое соединение, затем HTTP-прокси %PROXY%.
echo [INFO] Остальные сайты остаются на прямом соединении.
echo.
echo Проверяем прямой доступ к LEDERG CORE...
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://lederg-core.lederg.workers.dev/health"
if errorlevel 1 (
  echo [WARN] Прямой маршрут недоступен. Проверяем прокси...
  curl.exe -fsS -L --proxy "http://%PROXY%" --connect-timeout 5 --max-time 12 -o NUL "https://lederg-core.lederg.workers.dev/health"
  if errorlevel 1 (
    echo [ERROR] Прямой маршрут и прокси не ответили. Проверь доступность прокси.
  ) else (
    echo [OK] Через прокси LEDERG CORE доступен.
  )
) else (
  echo [OK] Прямой маршрут до LEDERG CORE работает.
)
echo.
echo Закрой и заново открой браузер, если настройки не применились сразу.
echo Настройка действует только для программ, использующих системный PAC-прокси Windows.
pause
goto end

:disable
reg delete "%REGKEY%" /v AutoConfigURL /f >nul 2>&1
reg add "%REGKEY%" /v ProxyEnable /t REG_DWORD /d 0 /f >nul
echo.
echo [OK] Автоматическая маршрутизация LEDERG NET отключена.
echo PAC-файл оставлен в "%PAC%".
pause
goto end

:end
endlocal
