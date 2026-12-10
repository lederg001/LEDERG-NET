@echo off
setlocal EnableExtensions
chcp 65001 >nul
title LEDERG NET - RU CONNECT

set "REGKEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings"
set "BASE=%LOCALAPPDATA%\LEDERG\NET-RU"
set "PAC=%BASE%\lederg-net.pac"
set "BACKUP=%BASE%\proxy-backup.json"
set "PROXY=176.111.37.5:39811"
set "ROUTE=DIRECT; PROXY %PROXY%"

if /I "%~1"=="off" goto disable
if /I "%~1"=="remove" goto disable

echo.
echo  ============================================
echo        LEDERG NET - RU CONNECT
echo  ============================================
echo.
echo  1. Проверить маршрут и включить прокси-fallback
echo  2. Восстановить прежние настройки прокси
echo  3. Выход
echo.
choice /C 123 /N /M "Выбери действие: "
if errorlevel 3 goto end
if errorlevel 2 goto disable
if errorlevel 1 goto enable

:enable
if not exist "%BASE%" mkdir "%BASE%" >nul 2>&1
if not exist "%BASE%" (
  echo [ERROR] Не удалось создать папку LEDERG.
  pause
  goto end
)

if not exist "%BACKUP%" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$k='HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings';$names=@('AutoConfigURL','AutoDetect','ProxyEnable','ProxyServer','ProxyOverride');$saved=[ordered]@{};foreach($name in $names){$item=Get-ItemProperty -Path $k -Name $name -ErrorAction SilentlyContinue;if($null -ne $item -and $item.PSObject.Properties.Name -contains $name){$saved[$name]=$item.$name}};ConvertTo-Json -InputObject $saved -Compress | Set-Content -LiteralPath '%BACKUP%' -Encoding UTF8"
  if errorlevel 1 (
    echo [ERROR] Не удалось сохранить прежние настройки прокси. Ничего не меняю.
    pause
    goto end
  )
)

echo.
echo Проверяем прямой доступ к LEDERG NET...
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://lederg-net.cc.cd/"
if errorlevel 1 goto proxy_check
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://lederg-core.lederg.workers.dev/health"
if errorlevel 1 goto proxy_check
curl.exe -fsS -L --connect-timeout 4 --max-time 8 -o NUL "https://ledmail.cc.cd/api/health"
if errorlevel 1 goto proxy_check

set "ROUTE=DIRECT; PROXY %PROXY%"
echo [OK] Портал, CORE и MAIL доступны напрямую.
goto write_pac

:proxy_check
echo [WARN] Один из прямых маршрутов недоступен. Проверяем HTTP-прокси...
curl.exe --proxy "http://%PROXY%" -fsS -L --connect-timeout 5 --max-time 12 -o NUL "https://lederg-net.cc.cd/"
if errorlevel 1 goto proxy_failed
curl.exe --proxy "http://%PROXY%" -fsS -L --connect-timeout 5 --max-time 12 -o NUL "https://lederg-core.lederg.workers.dev/health"
if errorlevel 1 goto proxy_failed
curl.exe --proxy "http://%PROXY%" -fsS -L --connect-timeout 5 --max-time 12 -o NUL "https://ledmail.cc.cd/api/health"
if errorlevel 1 goto proxy_failed

set "ROUTE=PROXY %PROXY%; DIRECT"
echo [OK] Прокси доступен. Для LEDERG включён приоритет прокси.
goto write_pac

:proxy_failed
set "ROUTE=DIRECT; PROXY %PROXY%"
echo [ERROR] Прямой маршрут и прокси не прошли проверку.
echo [INFO] Оставляю прямое соединение с резервной попыткой через прокси.

:write_pac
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

set "PAC_URL=file:///%PAC:\=/%"
reg add "%REGKEY%" /v AutoConfigURL /t REG_SZ /d "%PAC_URL%" /f >nul
if errorlevel 1 goto settings_error
reg add "%REGKEY%" /v AutoDetect /t REG_DWORD /d 0 /f >nul
if errorlevel 1 goto settings_error
reg add "%REGKEY%" /v ProxyEnable /t REG_DWORD /d 0 /f >nul
if errorlevel 1 goto settings_error

echo.
echo [OK] LEDERG NET RU CONNECT включён.
echo [INFO] Маршрут: %ROUTE%
echo [INFO] Прокси без логина и пароля: %PROXY%
echo [INFO] Через PAC идут только LEDERG NET, LEDERG CORE и LEDERG MAIL.
echo [INFO] Остальные сайты остаются на DIRECT.
echo [INFO] Для повторной проверки запусти BAT ещё раз.
echo [INFO] Перезапусти браузер, если настройки не применились сразу.
echo.
pause
goto end

:settings_error
echo [ERROR] Не удалось применить настройки Windows. Восстанавливаю прежние значения.
goto disable

:disable
if not exist "%BACKUP%" (
  echo.
  echo [INFO] Резервная копия не найдена. Системные настройки не менялись.
  pause
  goto end
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$k='HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings';$saved=Get-Content -LiteralPath '%BACKUP%' -Raw | ConvertFrom-Json;$names=@('AutoConfigURL','AutoDetect','ProxyEnable','ProxyServer','ProxyOverride');foreach($name in $names){if($saved.PSObject.Properties.Name -contains $name){$value=$saved.$name;if($name -eq 'AutoDetect' -or $name -eq 'ProxyEnable'){New-ItemProperty -Path $k -Name $name -Value ([int]$value) -PropertyType DWord -Force | Out-Null}else{New-ItemProperty -Path $k -Name $name -Value ([string]$value) -PropertyType String -Force | Out-Null}}else{Remove-ItemProperty -Path $k -Name $name -ErrorAction SilentlyContinue}}"
if errorlevel 1 (
  echo [ERROR] Не удалось восстановить настройки. Резервная копия сохранена.
  pause
  goto end
)
del "%BACKUP%" >nul 2>&1
del "%PAC%" >nul 2>&1
echo.
echo [OK] Прежние настройки прокси Windows восстановлены.
pause
goto end

:end
endlocal
