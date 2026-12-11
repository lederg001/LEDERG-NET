param(
  [ValidateSet('menu','on','off','status','pacserver')][string]$Action = 'menu',
  [ValidateSet('uk','en','ru')][string]$Language = 'ru'
)

$ErrorActionPreference = 'Stop'
try {
  & "$env:SystemRoot\System32\chcp.com" 65001 *> $null
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {}

$Root = Join-Path $env:LOCALAPPDATA 'LEDERG\NET-ACCELERATION'
$StatePath = Join-Path $Root 'dns-acceleration-state.json'
$ProxyStatePath = Join-Path $Root 'http-proxy-state.json'
$PacPath = Join-Path $Root 'lederg-net-proxy.pac'
$ProxyAddress = '176.111.37.5'
$ProxyPort = 39811
$ProxyUrl = 'http://' + $ProxyAddress + ':' + $ProxyPort
$PacServerPort = 39182
$PacUrl = 'http://127.0.0.1:' + $PacServerPort + '/lederg-net-proxy.pac'
$PacRunValueName = 'LEDERG NET PAC Server'
$LegacyStatePath = Join-Path $Root 'acceleration-state.json'
$LegacyPacPath = Join-Path $Root 'lederg-net-acceleration.pac'
$PacContent = @'
function FindProxyForURL(url, host) {
  host = String(host).toLowerCase();
  if (host === "lederg-net.cc.cd" || dnsDomainIs(host, ".lederg-net.cc.cd")) {
    return "PROXY 176.111.37.5:39811";
  }
  return "DIRECT";
}
'@
$RunKeyPath = 'Software\Microsoft\Windows\CurrentVersion\Run'
$InternetSettingsPath = 'Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$RunValueName = 'LEDERG NET Acceleration'
$NetshPath = Join-Path $env:SystemRoot 'System32\netsh.exe'
$ScriptPath = $PSCommandPath

$Resolvers = @(
  [pscustomobject]@{ Name='Google'; Address='8.8.8.8'; Template='https://dns.google/dns-query'; DohHost='dns.google:443' },
  [pscustomobject]@{ Name='Cloudflare'; Address='1.1.1.1'; Template='https://cloudflare-dns.com/dns-query'; DohHost='cloudflare-dns.com:443' }
)
$Targets = @(
  [pscustomobject]@{ Name='LEDERG NET portal'; Namespace=@('lederg-net.cc.cd','.lederg-net.cc.cd') },
  [pscustomobject]@{ Name='LEDERG CORE auth API'; Namespace=@('lederg-core.lederg.workers.dev') }
)
$BrowserTargets = @(
  [pscustomobject]@{
    Name='Google Chrome'
    KeyPath='Software\Policies\Google\Chrome'
    Executables=@(
      (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
      (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Google\Chrome\Application\chrome.exe'),
      (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    )
    Values=@(
      [pscustomobject]@{ Name='DnsOverHttpsMode'; Value='off'; Kind='String' },
      [pscustomobject]@{ Name='BuiltInDnsClientEnabled'; Value=0; Kind='DWord' }
    )
  },
  [pscustomobject]@{
    Name='Yandex Browser'
    KeyPath='Software\Policies\YandexBrowser'
    Executables=@(
      (Join-Path $env:LOCALAPPDATA 'Yandex\YandexBrowser\Application\browser.exe'),
      (Join-Path $env:ProgramFiles 'Yandex\YandexBrowser\Application\browser.exe'),
      (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Yandex\YandexBrowser\Application\browser.exe')
    )
    Values=@(
      [pscustomobject]@{ Name='DnsOverHttpsMode'; Value='off'; Kind='String' }
    )
  }
)

$Text = @{
  ru = @{
    title='LEDERG NET HTTP PROXY'; menu='ГЛАВНОЕ МЕНЮ'; enable='Включить HTTP-прокси только для LEDERG NET'; disable='Отключить прокси и восстановить прежние настройки'; status='Проверить состояние прокси'; exit='Выход'; choose='Ваш выбор'
    dnsTitle='ЗАЩИЩЁННЫЙ DNS ТОЛЬКО ДЛЯ LEDERG'; dnsGoogle='Google DNS — основной'; dnsCloudflare='Cloudflare DNS — резервный'; dnsReady='Правила DoH установлены только для доменов LEDERG.'; dnsFailed='Не удалось разрешить домен через выбранные DNS.'
    portal='Проверяем сайт LEDERG NET'; core='Проверяем API авторизации LEDERG CORE'; httpsPortal='Сайт отвечает по HTTPS.'; httpsCore='API авторизации отвечает по HTTPS.'; httpsFailed='DNS работает, но HTTPS недоступен. Возможна фильтрация IP или TLS/SNI — один DNS её не обходит.'
    restored='Прокси LEDERG выключен; прежняя настройка восстановлена.'; already='HTTP-прокси LEDERG уже включён.'; unsupported='Не удалось настроить системную PAC-конфигурацию Windows.'; proxyAddress='HTTP-прокси: 176.111.37.5:39811'; proxyReady='Прокси ответил на HTTPS-проверку.'; proxyScope='Только lederg-net.cc.cd идёт через прокси; остальные домены — DIRECT. DNS не меняется.'; proxyFailed='Прокси не ответил на проверку. PAC сохранён, но соединение с прокси недоступно.'; proxyRestored='Прокси LEDERG выключен; прежняя настройка AutoConfigURL восстановлена.'
    needAdmin='Для установки правил DNS требуется подтверждение администратора Windows.'; conflict='Найдено другое правило DNS для домена LEDERG. Оно не изменено; обратитесь к администратору сети.'; error='ОШИБКА'; press='Нажмите Enter для продолжения.'
    noState='Правила LEDERG DNS не установлены.'; statusOn='LEDERG DNS активен'; backup='Сохранено состояние для безопасного отката.'; dohDisabled='DoH выключен глобально — включаем поддержку DoH для настроенных DNS-серверов.'
    dnsTargets='DNS не меняется. Прокси назначается только PAC-правилом для домена LEDERG NET.'
    cleanup='Удаляем старый HTTP-мост LEDERG и восстанавливаем настройки прокси, сохранённые до его включения...'
    resolverError='Не удалось безопасно настроить DoH-сервер {0}: {1}'
    browserDns='Браузеры переводятся на системный DNS: только LEDERG-домены используют Windows DoH Google/Cloudflare; остальные домены — DNS сетевого адаптера.'
    browserRestart='Полностью перезапусти Chrome/Яндекс Браузер, чтобы применить системный PAC.'
    browserConflict='Политика {0} в {1} уже задана другим администратором и не изменена.'
  }
  uk = @{
    title='LEDERG NET HTTP PROXY'; menu='ГОЛОВНЕ МЕНЮ'; enable='Увімкнути HTTP-проксі лише для LEDERG NET'; disable='Вимкнути проксі та відновити попередні налаштування'; status='Перевірити стан проксі'; exit='Вихід'; choose='Ваш вибір'
    dnsTitle='ЗАХИЩЕНИЙ DNS ЛИШЕ ДЛЯ LEDERG'; dnsGoogle='Google DNS — основний'; dnsCloudflare='Cloudflare DNS — резервний'; dnsReady='Правила DoH встановлені лише для доменів LEDERG.'; dnsFailed='Не вдалося визначити домен через вибрані DNS.'
    portal='Перевіряємо сайт LEDERG NET'; core='Перевіряємо API авторизації LEDERG CORE'; httpsPortal='Сайт відповідає через HTTPS.'; httpsCore='API авторизації відповідає через HTTPS.'; httpsFailed='DNS працює, але HTTPS недоступний. Можлива фільтрація IP або TLS/SNI — сам DNS її не обходить.'
    restored='Проксі LEDERG вимкнено; попередні налаштування відновлено.'; already='HTTP-проксі LEDERG уже ввімкнено.'; unsupported='Не вдалося налаштувати системну PAC-конфігурацію Windows.'; proxyAddress='HTTP-проксі: 176.111.37.5:39811'; proxyReady='Проксі відповів на HTTPS-перевірку.'; proxyScope='Лише lederg-net.cc.cd іде через проксі; інші домени — DIRECT. DNS не змінюється.'; proxyFailed='Проксі не відповів на перевірку. PAC збережено, але з’єднання з проксі недоступне.'; proxyRestored='Проксі LEDERG вимкнено; попередній AutoConfigURL відновлено.'
    needAdmin='Для встановлення правил DNS потрібне підтвердження адміністратора Windows.'; conflict='Знайдено інше правило DNS для домену LEDERG. Його не змінено; зверніться до адміністратора мережі.'; error='ПОМИЛКА'; press='Натисніть Enter, щоб продовжити.'
    noState='Правила LEDERG DNS не встановлені.'; statusOn='LEDERG DNS активний'; backup='Стан збережено для безпечного відкату.'; dohDisabled='DoH глобально вимкнений — вмикаємо DoH для налаштованих DNS-серверів.'
    dnsTargets='DNS не змінюється. Проксі призначається лише PAC-правилом для домену LEDERG NET.'
    cleanup='Видаляємо старий HTTP-міст LEDERG та відновлюємо налаштування проксі, збережені до його увімкнення...'
    resolverError='Не вдалося безпечно налаштувати DoH-сервер {0}: {1}'
    browserDns='Браузери переведені на системний DNS: лише домени LEDERG використовують Windows DoH Google/Cloudflare; інші домени — DNS мережевого адаптера.'
    browserRestart='Повністю перезапусти Chrome/Яндекс Браузер, щоб застосувати системний PAC.'
    browserConflict='Політика {0} у {1} уже задана іншим адміністратором і не змінена.'
  }
  en = @{
    title='LEDERG NET HTTP PROXY'; menu='MAIN MENU'; enable='Enable HTTP proxy only for LEDERG NET'; disable='Disable proxy and restore previous settings'; status='Check proxy status'; exit='Exit'; choose='Select'
    dnsTitle='SECURE DNS FOR LEDERG DOMAINS ONLY'; dnsGoogle='Google DNS — primary'; dnsCloudflare='Cloudflare DNS — backup'; dnsReady='DoH rules are installed for LEDERG domains only.'; dnsFailed='Unable to resolve the domain through the selected DNS servers.'
    portal='Checking LEDERG NET website'; core='Checking LEDERG CORE authentication API'; httpsPortal='Website responds over HTTPS.'; httpsCore='Authentication API responds over HTTPS.'; httpsFailed='DNS works, but HTTPS is unavailable. IP or TLS/SNI filtering may be present; DNS alone cannot bypass it.'
    restored='LEDERG proxy disabled; previous settings restored.'; already='LEDERG HTTP proxy is already enabled.'; unsupported='Could not configure the Windows PAC setting.'; proxyAddress='HTTP proxy: 176.111.37.5:39811'; proxyReady='The proxy responded to the HTTPS check.'; proxyScope='Only lederg-net.cc.cd uses the proxy; all other hosts go DIRECT. DNS is unchanged.'; proxyFailed='The proxy did not answer the check. PAC is installed, but the proxy is unreachable.'; proxyRestored='LEDERG proxy disabled; previous AutoConfigURL restored.'
    needAdmin='Windows administrator approval is required to install DNS rules.'; conflict='A different DNS policy already covers a LEDERG domain. It was not changed; contact your network administrator.'; error='ERROR'; press='Press Enter to continue.'
    noState='LEDERG DNS rules are not installed.'; statusOn='LEDERG DNS is active'; backup='State saved for safe rollback.'; dohDisabled='DoH is globally disabled — enabling DoH support for the configured DNS servers.'
    dnsTargets='DNS is unchanged. The proxy is assigned only by the PAC rule for the LEDERG NET hostname.'
    cleanup='Removing the old LEDERG HTTP bridge and restoring proxy settings saved before it was enabled...'
    resolverError='Could not safely configure DoH server {0}: {1}'
    browserDns='Browsers now use the Windows DNS client: only LEDERG domains use Windows Google/Cloudflare DoH; other domains keep the adapter DNS.'
    browserRestart='Restart Chrome/Yandex Browser. Check chrome://policy or browser://policy.'
    browserConflict='Policy {0} in {1} is already set by another administrator and was not changed.'
  }
}

function T { param([string]$Key); return [string]$Text[$Language][$Key] }
function Write-Status { param([string]$Message,[ConsoleColor]$Color=[ConsoleColor]::Gray); Write-Host $Message -ForegroundColor $Color }
function Save-Json { param([string]$Path,$Value); [System.IO.File]::WriteAllText($Path,($Value | ConvertTo-Json -Depth 12),(New-Object System.Text.UTF8Encoding($false))) }
function Write-Log { param([string]$Message); try { Add-Content -LiteralPath (Join-Path $Root 'dns-acceleration.log') -Value ((Get-Date).ToString('s') + ' ' + $Message) -Encoding UTF8 } catch {} }

function Test-Administrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Ensure-Administrator {
  if (Test-Administrator) { return }
  Write-Status (T 'needAdmin') Yellow
  $arguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + $ScriptPath + '" -Action ' + $Action + ' -Language ' + $Language
  $process = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -Verb RunAs -Wait -PassThru
  exit $process.ExitCode
}
function Invoke-Netsh {
  param([string[]]$Arguments)
  $output = & $NetshPath @Arguments 2>&1
  $code = $LASTEXITCODE
  $text = ($output | Out-String).Trim()
  if ($code -ne 0) { throw ('netsh ' + ($Arguments -join ' ') + ': ' + $text) }
  return $text
}
function Get-GlobalDohMode {
  $output = Invoke-Netsh -Arguments @('dnsclient','show','global')
  $match = [regex]::Match($output,'(?im)^\s*(?:DoH|DNS over HTTPS)\s*[:=]\s*(yes|no|auto)\b')
  if (-not $match.Success) {
    $dump = Invoke-Netsh -Arguments @('dnsclient','dump')
    $match = [regex]::Match($dump,'(?im)^\s*(?:set|add)\s+global[^\r\n]*\bdoh=(yes|no|auto)\b')
  }
  if (-not $match.Success) { throw 'Windows did not report its global DoH mode; no DNS settings were changed.' }
  return $match.Groups[1].Value.ToLowerInvariant()
}
function Get-DohSnapshot {
  param([string]$Address)
  $entry = $null
  if (Get-Command Get-DnsClientDohServerAddress -ErrorAction SilentlyContinue) {
    $entry = Get-DnsClientDohServerAddress -ServerAddress $Address -ErrorAction SilentlyContinue |
      Where-Object { $_.ServerAddress -eq $Address } | Select-Object -First 1
  }
  if ($entry) {
    $template = [string]$entry.DohTemplate
    $dohHost = ''
    try { $dohHost = ([uri]$template).Host + ':443' } catch {}
    return [pscustomobject]@{
      server=$Address; existed=$true; template=$template; dohHost=$dohHost
      autoUpgrade=[bool]$entry.AutoUpgrade; udpFallback=[bool]$entry.AllowFallbackToUdp
    }
  }

  $output = Invoke-Netsh -Arguments @('dnsclient','show','encryption',('server=' + $Address))
  if ($output -match [regex]::Escape($Address)) {
    $templateMatch = [regex]::Match($output,'(?im)^\s*(?:DoH\s*Template|DohTemplate)\s*[:=]\s*(https?://\S+)')
    $hostMatch = [regex]::Match($output,'(?im)^\s*(?:DoT\s*Host|DohHost)\s*[:=]\s*(\S+)')
    $autoMatch = [regex]::Match($output,'(?im)^\s*(?:Auto\s*Upgrade|AutoUpgrade)\s*[:=]\s*(yes|no|true|false)')
    $fallbackMatch = [regex]::Match($output,'(?im)^\s*(?:UDP\s*Fallback|UdpFallback)\s*[:=]\s*(yes|no|true|false)')
    if (-not $templateMatch.Success -or -not $autoMatch.Success -or -not $fallbackMatch.Success) {
      throw 'An existing encrypted DNS entry could not be read safely. It will not be overwritten.'
    }
    $dohHost = if ($hostMatch.Success) { $hostMatch.Groups[1].Value } else { ([uri]$templateMatch.Groups[1].Value).Host + ':443' }
    return [pscustomobject]@{
      server=$Address; existed=$true; template=$templateMatch.Groups[1].Value; dohHost=$dohHost
      autoUpgrade=($autoMatch.Groups[1].Value -match '^(yes|true)$')
      udpFallback=($fallbackMatch.Groups[1].Value -match '^(yes|true)$')
    }
  }
  return [pscustomobject]@{ server=$Address; existed=$false; template=''; dohHost=''; autoUpgrade=$false; udpFallback=$false }
}
function Set-DohResolver {
  param($Resolver,$Snapshot)
  $verb = if ($Snapshot.existed) { 'set' } else { 'add' }
  Invoke-Netsh -Arguments @(
    'dnsclient',$verb,'encryption',
    ('server=' + $Resolver.Address),
    ('dohtemplate=' + $Resolver.Template),
    ('dothost=' + $Resolver.DohHost),
    'autoupgrade=yes','udpfallback=no'
  ) | Out-Null
}
function Restore-DohResolver {
  param($Snapshot)
  if ($Snapshot.existed) {
    Invoke-Netsh -Arguments @(
      'dnsclient','set','encryption',
      ('server=' + $Snapshot.server),
      ('dohtemplate=' + $Snapshot.template),
      ('dothost=' + $Snapshot.dohHost),
      ('autoupgrade=' + $(if($Snapshot.autoUpgrade){'yes'}else{'no'})),
      ('udpfallback=' + $(if($Snapshot.udpFallback){'yes'}else{'no'}))
    ) | Out-Null
  } else {
    try { Invoke-Netsh -Arguments @('dnsclient','delete','encryption',('server=' + $Snapshot.server),'protocol=doh') | Out-Null } catch {}
    if (Get-Command Remove-DnsClientDohServerAddress -ErrorAction SilentlyContinue) {
      try { Remove-DnsClientDohServerAddress -ServerAddress $Snapshot.server -ErrorAction SilentlyContinue } catch {}
    }
  }
}
function Test-TargetOverlap {
  param($ExistingRule,[string[]]$TargetNamespaces)
  foreach ($existingNamespace in @($ExistingRule.Namespace)) {
    $candidate = ([string]$existingNamespace).Trim().TrimStart('.').ToLowerInvariant()
    if (-not $candidate) { continue }
    foreach ($target in $TargetNamespaces) {
      $normalized = ([string]$target).Trim().TrimStart('.').ToLowerInvariant()
      if ($candidate -eq $normalized -or $normalized.EndsWith('.' + $candidate)) { return $true }
    }
  }
  return $false
}
function Add-TargetRule {
  param($Target,[string[]]$NameServers)
  $rule = Add-DnsClientNrptRule -Namespace $Target.Namespace -NameServers $NameServers -DisplayName ('LEDERG NET DoH - ' + $Target.Name) -Comment 'Managed by LEDERG NET DNS acceleration' -PassThru
  return [pscustomobject]@{ name=[string]$rule.Name; namespace=@($Target.Namespace); displayName=[string]$rule.DisplayName }
}
function Test-NameResolution {
  param([string]$HostName)
  try {
    $result = Resolve-DnsName -Name $HostName -Type A -DnsOnly -NoHostsFile -ErrorAction Stop |
      Where-Object { $_.IPAddress } | Select-Object -First 1
    if ($result) { Write-Log ('DNS OK host=' + $HostName + ' ip=' + $result.IPAddress); return $true }
  } catch { Write-Log ('DNS FAILED host=' + $HostName + ' error=' + $_.Exception.GetType().Name) }
  return $false
}
function Test-HttpsDirect {
  param([string]$Uri)
  $request = [System.Net.HttpWebRequest]::Create($Uri)
  $request.Method = 'GET'
  $request.Proxy = $null
  $request.Timeout = 12000
  $request.ReadWriteTimeout = 12000
  $request.AllowAutoRedirect = $true
  $request.KeepAlive = $false
  try {
    $response = $request.GetResponse()
    try { return [int]$response.StatusCode } finally { $response.Close() }
  } catch [System.Net.WebException] {
    if ($_.Exception.Response) {
      try { return [int]$_.Exception.Response.StatusCode } finally { $_.Exception.Response.Close() }
    }
    return 0
  }
}
function Get-RegistrySnapshot {
  param([string]$KeyPath,[string[]]$Names)
  $snapshot = [ordered]@{}
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($KeyPath,$false)
  try {
    foreach ($name in $Names) {
      $exists = $false; $value = $null; $kind = 'String'
      if ($key) {
        $exists = $key.GetValueNames() -contains $name
        if ($exists) { $value = $key.GetValue($name); $kind = $key.GetValueKind($name).ToString() }
      }
      $snapshot[$name] = [ordered]@{ exists=$exists; value=$value; kind=$kind }
    }
  } finally { if ($key) { $key.Close() } }
  return $snapshot
}
function Restore-RegistrySnapshot {
  param([string]$KeyPath,$Snapshot)
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($KeyPath)
  try {
    foreach ($property in $Snapshot.PSObject.Properties) {
      $entry = $property.Value
      if ($entry.exists) {
        $kind = [Microsoft.Win32.RegistryValueKind]$entry.kind
        $key.SetValue($property.Name,$entry.value,$kind)
      } else {
        $key.DeleteValue($property.Name,$false)
      }
    }
    $key.Flush()
  } finally { $key.Close() }
}

function Get-MachineRegistrySnapshot {
  param([string]$KeyPath,[string[]]$Names)
  $snapshot = [ordered]@{}
  $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($KeyPath,$false)
  try {
    foreach ($name in $Names) {
      $exists = $false; $value = $null; $kind = 'String'
      if ($key) {
        $exists = $key.GetValueNames() -contains $name
        if ($exists) {
          $value = $key.GetValue($name,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
          $kind = $key.GetValueKind($name).ToString()
        }
      }
      $snapshot[$name] = [ordered]@{ exists=$exists; value=$value; kind=$kind }
    }
  } finally { if ($key) { $key.Close() } }
  return [pscustomobject]$snapshot
}
function Restore-MachineRegistrySnapshot {
  param([string]$KeyPath,$Snapshot)
  $key = [Microsoft.Win32.Registry]::LocalMachine.CreateSubKey($KeyPath)
  try {
    foreach ($property in $Snapshot.PSObject.Properties) {
      $entry = $property.Value
      if ($entry.exists) {
        $kind = [Microsoft.Win32.RegistryValueKind]$entry.kind
        $key.SetValue($property.Name,$entry.value,$kind)
      } else {
        $key.DeleteValue($property.Name,$false)
      }
    }
    $key.Flush()
  } finally { $key.Close() }
}
function Set-BrowserDnsPolicies {
  param($State)
  if ($State -is [System.Collections.IDictionary]) {
    if (-not $State.Contains('browserPolicySnapshots')) { $State['browserPolicySnapshots'] = @() }
  } elseif ($null -eq $State.PSObject.Properties['browserPolicySnapshots']) {
    $State | Add-Member -NotePropertyName browserPolicySnapshots -NotePropertyValue @()
  }
  foreach ($browser in $BrowserTargets) {
    $installed = @($browser.Executables | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
    if (-not $installed) {
      Write-Log ('BROWSER NOT INSTALLED name=' + $browser.Name)
      continue
    }
    $snapshot = @($State.browserPolicySnapshots | Where-Object { $_.keyPath -eq $browser.KeyPath } | Select-Object -First 1)
    if (-not $snapshot) {
      $names = @($browser.Values | ForEach-Object { $_.Name })
      $values = Get-MachineRegistrySnapshot -KeyPath $browser.KeyPath -Names $names
      $snapshot = [pscustomobject]@{ name=$browser.Name; keyPath=$browser.KeyPath; values=$values }
      $State.browserPolicySnapshots = @($State.browserPolicySnapshots) + @($snapshot)
      Save-DnsState -State $State
    }
    $key = [Microsoft.Win32.Registry]::LocalMachine.CreateSubKey($browser.KeyPath)
    try {
      foreach ($setting in $browser.Values) {
        $saved = $snapshot[0].values.PSObject.Properties[$setting.Name].Value
        $exists = [bool]$saved.exists
        $already = $false
        if ($exists) {
          $already = ($saved.kind -eq $setting.Kind -and [string]$saved.value -eq [string]$setting.Value)
          if (-not $already) {
            Write-Status ((T 'browserConflict') -f $setting.Name,$browser.Name) Yellow
            Write-Log ('BROWSER POLICY CONFLICT browser=' + $browser.Name + ' value=' + $setting.Name)
            continue
          }
        }
        if (-not $already) {
          $kind = [Microsoft.Win32.RegistryValueKind]$setting.Kind
          $key.SetValue($setting.Name,$setting.Value,$kind)
          Write-Log ('BROWSER POLICY SET browser=' + $browser.Name + ' value=' + $setting.Name)
        }
      }
      $key.Flush()
    } finally { $key.Close() }
  }
  Save-DnsState -State $State
  Write-Status (T 'browserDns') Cyan
  Write-Status (T 'browserRestart') Yellow
  Write-Log 'SYSTEM DNS HANDOFF: browser DoH disabled temporarily; Windows NRPT handles LEDERG domains'
}
function Restore-BrowserDnsPolicies {
  param($State)
  foreach ($snapshot in @($State.browserPolicySnapshots)) {
    if (-not $snapshot -or -not $snapshot.keyPath -or -not $snapshot.values) { continue }
    try {
      Restore-MachineRegistrySnapshot -KeyPath $snapshot.keyPath -Snapshot $snapshot.values
      Write-Log ('BROWSER POLICY RESTORED browser=' + $snapshot.name)
    } catch {
      Write-Log ('BROWSER POLICY RESTORE FAILED browser=' + $snapshot.name + ' ' + $_.Exception.Message)
    }
  }
}

function Remove-LegacyService {
  param($LegacyState)
  $legacyPid = 0
  if ($LegacyState -and $LegacyState.servicePid) { $legacyPid = [int]$LegacyState.servicePid }
  if ($legacyPid -gt 0) {
    try {
      $processInfo = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $legacyPid) -ErrorAction Stop
      if ($processInfo -and $processInfo.CommandLine -and
          $processInfo.CommandLine.Contains('LEDERG-NET-ACCELERATION.ps1') -and
          $processInfo.CommandLine.Contains('-Service')) {
        Stop-Process -Id $legacyPid -Force -ErrorAction SilentlyContinue
      }
    } catch {}
  }
}
function Remove-LegacyHttpProxy {
  Write-Status (T 'cleanup') DarkGray
  $legacy = $null
  if (Test-Path -LiteralPath $LegacyStatePath) {
    try { $legacy = Get-Content -LiteralPath $LegacyStatePath -Raw | ConvertFrom-Json } catch {}
  }
  if ($legacy -and $legacy.originalInternet) {
    Restore-RegistrySnapshot -KeyPath $InternetSettingsPath -Snapshot $legacy.originalInternet
  } else {
    $settings = Get-RegistrySnapshot -KeyPath $InternetSettingsPath -Names @('AutoConfigURL')
    $value = [string]$settings.AutoConfigURL.value
    if ($settings.AutoConfigURL.exists -and $value -match 'LEDERG[\\/]NET-(RU|ACCELERATION)') {
      $snapshot = [pscustomobject]@{ AutoConfigURL=[pscustomobject]@{ exists=$false; value=$null; kind='String' } }
      Restore-RegistrySnapshot -KeyPath $InternetSettingsPath -Snapshot $snapshot
    }
  }
  if ($legacy -and $legacy.originalRun) {
    $snapshot = [pscustomobject]@{ $RunValueName=$legacy.originalRun }
    Restore-RegistrySnapshot -KeyPath $RunKeyPath -Snapshot $snapshot
  } else {
    $run = Get-RegistrySnapshot -KeyPath $RunKeyPath -Names @($RunValueName)
    if ($run.$RunValueName.exists -and ([string]$run.$RunValueName.value) -match 'LEDERG-NET-ACCELERATION\.ps1') {
      $snapshot = [pscustomobject]@{ $RunValueName=[pscustomobject]@{ exists=$false; value=$null; kind='String' } }
      Restore-RegistrySnapshot -KeyPath $RunKeyPath -Snapshot $snapshot
    }
  }
  Remove-LegacyService -LegacyState $legacy
  if (Test-Path -LiteralPath $LegacyPacPath) { Remove-Item -LiteralPath $LegacyPacPath -Force -ErrorAction SilentlyContinue }
  if (Test-Path -LiteralPath $LegacyStatePath) { Remove-Item -LiteralPath $LegacyStatePath -Force -ErrorAction SilentlyContinue }
}
function Save-DnsState { param($State); Save-Json -Path $StatePath -Value $State }
function Restore-DnsState {
  param($State,[switch]$RemoveStateFile)
  Restore-BrowserDnsPolicies -State $State
  foreach ($rule in @($State.createdRules)) {
    if ($rule.name) {
      try { Remove-DnsClientNrptRule -Name $rule.name -Force -ErrorAction Stop | Out-Null; Write-Log ('NRPT REMOVED ' + $rule.name) } catch { Write-Log ('NRPT REMOVE FAILED ' + $rule.name + ' ' + $_.Exception.Message) }
    }
  }
  foreach ($snapshot in @($State.dohSnapshots)) {
    try { Restore-DohResolver -Snapshot $snapshot; Write-Log ('DOH RESTORED ' + $snapshot.server) } catch { Write-Log ('DOH RESTORE FAILED ' + $snapshot.server + ' ' + $_.Exception.Message) }
  }
  if ($State.globalDohChanged -and $State.globalDohBefore) {
    try { Invoke-Netsh -Arguments @('dnsclient','set','global',('doh=' + $State.globalDohBefore)) | Out-Null } catch { Write-Log ('GLOBAL DOH RESTORE FAILED ' + $_.Exception.Message) }
  }
  try { Clear-DnsClientCache -ErrorAction SilentlyContinue } catch {}
  if ($RemoveStateFile -and (Test-Path -LiteralPath $StatePath)) { Remove-Item -LiteralPath $StatePath -Force }
}
function Get-SavedDnsState {
  if (-not (Test-Path -LiteralPath $StatePath)) { return $null }
  try {
    $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if ($state.version -eq 1 -and $state.createdRules -ne $null -and $state.dohSnapshots -ne $null) { return $state }
  } catch {}
  throw 'The saved LEDERG DNS state is damaged. It was not overwritten; use OFF only after reviewing the state file.'
}
function Assert-DnsClientSupport {
  foreach ($command in @('Add-DnsClientNrptRule','Get-DnsClientNrptRule','Remove-DnsClientNrptRule','Resolve-DnsName','Clear-DnsClientCache')) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw (T 'unsupported') }
  }
  if (-not (Test-Path -LiteralPath $NetshPath)) { throw (T 'unsupported') }
  try {
    Invoke-Netsh -Arguments @('dnsclient','show','state') | Out-Null
    [void](Get-GlobalDohMode)
  } catch { throw (T 'unsupported') }
}
function Assert-NoForeignNrptRules {
  param($State)
  $managed = @($State.createdRules | ForEach-Object { [string]$_.name })
  $existing = @(Get-DnsClientNrptRule -ErrorAction Stop)
  foreach ($target in $Targets) {
    foreach ($rule in $existing) {
      if ($managed -contains [string]$rule.Name) { continue }
      if (Test-TargetOverlap -ExistingRule $rule -TargetNamespaces $target.Namespace) {
        Write-Log ('NRPT CONFLICT target=' + $target.Name + ' rule=' + $rule.Name)
        throw (T 'conflict')
      }
    }
  }
}
function Get-SavedProxyState {
  if (-not (Test-Path -LiteralPath $ProxyStatePath)) { return $null }
  try {
    $state = Get-Content -LiteralPath $ProxyStatePath -Raw | ConvertFrom-Json
    if ($state.version -eq 1 -and $state.originalInternet -ne $null -and $state.pacPath -eq $PacPath) { return $state }
  } catch {}
  throw 'The saved LEDERG HTTP proxy state is damaged. Review the state file before continuing.'
}
function Start-PacServer {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,[int]$PacServerPort)
  $listener.Start()
  while ($true) {
    $client = $null; $reader = $null
    try {
      $client = $listener.AcceptTcpClient()
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream,[System.Text.Encoding]::ASCII)
      $requestLine = $reader.ReadLine()
      while ($null -ne ($headerLine = $reader.ReadLine())) { if ($headerLine -eq '') { break } }
      if ($requestLine -match '^GET /lederg-net-proxy\.pac(?:\?| )') {
        $body = [System.IO.File]::ReadAllBytes($PacPath)
        $head = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/x-ns-proxy-autoconfig`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n")
      } else {
        $body = [System.Text.Encoding]::ASCII.GetBytes('Not Found')
        $head = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
      }
      $stream.Write($head,0,$head.Length); $stream.Write($body,0,$body.Length); $stream.Flush()
    } catch { Write-Log ('PAC SERVER REQUEST ERROR ' + $_.Exception.Message) }
    finally { if ($reader) { $reader.Dispose() }; if ($client) { $client.Close() } }
  }
}
function Test-PacServer {
  try {
    $request = [System.Net.HttpWebRequest]::Create($PacUrl)
    $request.Method = 'GET'; $request.Proxy = $null; $request.Timeout = 1500
    $response = $request.GetResponse()
    try {
      $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
      try { return ($reader.ReadToEnd() -eq $PacContent) } finally { $reader.Dispose() }
    } finally { $response.Close() }
  } catch { return $false }
}
function Start-PacServerProcess {
  if (-not (Test-PacServer)) {
    $powershell = Join-Path $PSHOME 'powershell.exe'
    $arguments = '-NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $ScriptPath + '" -Action pacserver -Language ' + $Language
    $process = Start-Process -FilePath $powershell -ArgumentList $arguments -WindowStyle Hidden -PassThru
    $State.pacServerPid = $process.Id
    Save-Json -Path $ProxyStatePath -Value $State
    $ready = $false
    for ($attempt=0; $attempt -lt 24; $attempt++) {
      if (Test-PacServer) { $ready = $true; break }
      Start-Sleep -Milliseconds 250
    }
    if (-not $ready) {
      try {
        $candidate = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $process.Id) -ErrorAction Stop
        if ($candidate.CommandLine -and $candidate.CommandLine.Contains($ScriptPath) -and $candidate.CommandLine -match '(?i)-Action\s+pacserver') {
          Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        }
      } catch {}
      throw 'The local LEDERG PAC server did not start on 127.0.0.1:39182.'
    }
  }
}
function Stop-PacServerProcess {
  param($State)
  $processes = @()
  try {
    $processes = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction Stop | Where-Object {
      $_.CommandLine -and $_.CommandLine.Contains($ScriptPath) -and $_.CommandLine -match '(?i)-Action\s+pacserver'
    })
  } catch {}
  foreach ($process in $processes) {
    try { Stop-Process -Id ([int]$process.ProcessId) -Force -ErrorAction Stop; Write-Log ('PAC SERVER STOPPED pid=' + $process.ProcessId) } catch {}
  }
}
function Test-HttpProxyPortal {
  $request = [System.Net.HttpWebRequest]::Create('https://lederg-net.cc.cd/')
  $request.Method = 'GET'
  $request.Proxy = New-Object -TypeName System.Net.WebProxy -ArgumentList $ProxyUrl
  $request.Timeout = 12000; $request.ReadWriteTimeout = 12000
  $request.AllowAutoRedirect = $true; $request.KeepAlive = $false
  try {
    $response = $request.GetResponse()
    try { return [int]$response.StatusCode } finally { $response.Close() }
  } catch [System.Net.WebException] {
    if ($_.Exception.Response) {
      try { return [int]$_.Exception.Response.StatusCode } finally { $_.Exception.Response.Close() }
    }
    Write-Log ('PROXY HTTPS CHECK FAILED ' + $_.Exception.Status)
    return 0
  }
}
function Enable-HttpProxyAcceleration {
  New-Item -ItemType Directory -Path $Root -Force | Out-Null
  $dnsState = Get-SavedDnsState
  if ($dnsState) {
    Restore-DnsState -State $dnsState -RemoveStateFile
    Write-Log 'PREVIOUS LEDERG DNS ACCELERATION RESTORED'
  }
  Remove-LegacyHttpProxy
  $state = Get-SavedProxyState
  if (-not $state) {
    $snapshot = Get-RegistrySnapshot -KeyPath $InternetSettingsPath -Names @('AutoConfigURL')
    $runSnapshot = Get-RegistrySnapshot -KeyPath $RunKeyPath -Names @($PacRunValueName)
    $state = [ordered]@{ version=1; createdAt=(Get-Date).ToUniversalTime().ToString('o'); originalInternet=$snapshot; originalRun=$runSnapshot; pacPath=$PacPath }
    Save-Json -Path $ProxyStatePath -Value $state
  }
  try {
    [System.IO.File]::WriteAllText($PacPath,$PacContent,(New-Object System.Text.ASCIIEncoding))
    $pacUrl = $PacUrl
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($InternetSettingsPath)
    try { $key.SetValue('AutoConfigURL',$pacUrl,[Microsoft.Win32.RegistryValueKind]::String); $key.Flush() } finally { $key.Close() }
    $runCommand = '"' + (Join-Path $PSHOME 'powershell.exe') + '" -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $ScriptPath + '" -Action pacserver -Language ' + $Language
    $runKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($RunKeyPath)
    try { $runKey.SetValue($PacRunValueName,$runCommand,[Microsoft.Win32.RegistryValueKind]::String); $runKey.Flush() } finally { $runKey.Close() }
    Start-PacServerProcess
  } catch {
    Restore-RegistrySnapshot -KeyPath $InternetSettingsPath -Snapshot $state.originalInternet
    if ($state.originalRun) { Restore-RegistrySnapshot -KeyPath $RunKeyPath -Snapshot $state.originalRun }
    Stop-PacServerProcess -State $state
    if (Test-Path -LiteralPath $PacPath) { Remove-Item -LiteralPath $PacPath -Force }
    if (Test-Path -LiteralPath $ProxyStatePath) { Remove-Item -LiteralPath $ProxyStatePath -Force }
    throw
  }
  Write-Status (T 'proxyAddress') Cyan
  Write-Status (T 'proxyScope') Green
  Write-Status ((T 'backup') + ': ' + $ProxyStatePath) DarkGray
  Write-Log ('HTTP PAC ENABLED proxy=' + $ProxyUrl + ' scope=lederg-net.cc.cd')
  Write-Status (T 'browserRestart') Yellow
  $status = Test-HttpProxyPortal
  Write-Status ((T 'portal') + ': HTTP ' + $status) Cyan
  if ($status -ge 200 -and $status -lt 400) { Write-Status (T 'proxyReady') Green } else { Write-Status (T 'proxyFailed') Yellow }
}
function Disable-HttpProxyAcceleration {
  $dnsState = Get-SavedDnsState
  if ($dnsState) { Restore-DnsState -State $dnsState -RemoveStateFile }
  Remove-LegacyHttpProxy
  $state = Get-SavedProxyState
  if ($state) {
    Restore-RegistrySnapshot -KeyPath $InternetSettingsPath -Snapshot $state.originalInternet
    if ($state.originalRun) { Restore-RegistrySnapshot -KeyPath $RunKeyPath -Snapshot $state.originalRun }
    Stop-PacServerProcess -State $state
    if (Test-Path -LiteralPath $PacPath) { Remove-Item -LiteralPath $PacPath -Force }
    Remove-Item -LiteralPath $ProxyStatePath -Force
  }
  Write-Log 'HTTP PAC DISABLED; PREVIOUS AUTOCONFIGURL RESTORED'
  Write-Status (T 'proxyRestored') Green
}
function Show-HttpProxyStatus {
  $state = Get-SavedProxyState
  if (-not $state) { Write-Status (T 'noState') Yellow; return }
  $current = Get-RegistrySnapshot -KeyPath $InternetSettingsPath -Names @('AutoConfigURL')
  $active = $current.AutoConfigURL.exists -and ([string]$current.AutoConfigURL.value -eq $PacUrl)
  if ($active -and (Test-Path -LiteralPath $PacPath) -and (Test-PacServer)) {
    Write-Status (T 'statusOn') Green
    Write-Status (T 'proxyAddress') Cyan
    Write-Status (T 'proxyScope')
  } else { Write-Status (T 'proxyFailed') Yellow }
}

function Run-Menu {
  Clear-Host
  Write-Status '================================================' DarkRed
  Write-Status (T 'title') Red
  Write-Status '================================================' DarkRed
  Write-Status ''
  Write-Status (T 'menu') Cyan
  Write-Host ('1. ' + (T 'enable'))
  Write-Host ('2. ' + (T 'disable'))
  Write-Host ('3. ' + (T 'status'))
  Write-Host ('4. ' + (T 'exit'))
  $choice = Read-Host (T 'choose')
  if ($choice -eq '1') { return 'on' }
  if ($choice -eq '2') { return 'off' }
  if ($choice -eq '3') { return 'status' }
  return 'exit'
}

try {
  if ($Action -eq 'pacserver') { Start-PacServer; exit 0 }
  Ensure-Administrator
  if ($Action -eq 'menu') { $Action = Run-Menu }
  if ($Action -eq 'exit') { exit 0 }
  if ($Action -eq 'on') { Enable-HttpProxyAcceleration }
  elseif ($Action -eq 'off') { Disable-HttpProxyAcceleration }
  elseif ($Action -eq 'status') { Show-HttpProxyStatus }
  [void](Read-Host (T 'press'))
  exit 0
} catch {
  Write-Status ((T 'error') + ': ' + $_.Exception.Message) Red
  Write-Log ('ERROR ' + $_.Exception.GetType().Name + ' ' + $_.Exception.Message)
  [void](Read-Host (T 'press'))
  exit 1
}
