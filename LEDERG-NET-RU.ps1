param(
  [ValidateSet('menu','on','off')]
  [string]$Action = 'menu'
)

$ErrorActionPreference = 'Stop'
$Root = Join-Path $env:LOCALAPPDATA 'LEDERG\NET-RU'
$PacPath = Join-Path $Root 'lederg-net.pac'
$StatePath = Join-Path $Root 'proxy-backup.json'
$ProxyAddress = '176.111.37.5:39811'
$PortalUrl = 'https://lederg-net.cc.cd/'
$InternetSettingsPath = 'Software\Microsoft\Windows\CurrentVersion\Internet Settings'

function Write-Status {
  param([string]$Message, [ConsoleColor]$Color = [ConsoleColor]::Gray)
  Write-Host $Message -ForegroundColor $Color
}

function Test-Portal {
  param([switch]$UseProxy)
  $curl = Get-Command 'curl.exe' -ErrorAction SilentlyContinue
  if (-not $curl) { return $false }
  $curlArgs = @('--silent','--show-error','--fail','--location','--connect-timeout','5','--max-time','12','--output','NUL')
  if ($UseProxy) { $curlArgs += @('--proxy',"http://$ProxyAddress") }
  $curlArgs += $PortalUrl
  & $curl.Source @curlArgs 2>$null | Out-Null
  return ($LASTEXITCODE -eq 0)
}

function Get-OriginalSettings {
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($InternetSettingsPath,$false)
  $items = [ordered]@{}
  foreach ($name in @('AutoConfigURL','AutoDetect','ProxyEnable')) {
    $exists = $false; $value = $null; $kind = 'String'
    if ($key) {
      $exists = $key.GetValueNames() -contains $name
      if ($exists) { $value = $key.GetValue($name); $kind = $key.GetValueKind($name).ToString() }
    }
    if ($name -eq 'AutoConfigURL' -and $exists -and ([string]$value -match 'LEDERG[\\/]NET-RU')) {
      $exists = $false; $value = $null; $kind = 'String'
    }
    $items[$name] = [ordered]@{ exists=$exists; value=$value; kind=$kind }
  }
  if ($key) { $key.Close() }
  return $items
}

function Get-SavedOriginal {
  if (Test-Path -LiteralPath $StatePath) {
    try {
      $saved = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
      if ($saved.original) { return $saved.original }
    } catch { Write-Status 'Existing state file is not readable; creating a fresh backup.' Yellow }
  }
  return Get-OriginalSettings
}

function Refresh-InternetSettings {
  if (-not ('LEDERGInternetSettings' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LEDERGInternetSettings {
  [DllImport("wininet.dll", SetLastError = true)]
  public static extern bool InternetSetOption(IntPtr hInternet, int option, IntPtr buffer, int length);
}
'@
  }
  [void][LEDERGInternetSettings]::InternetSetOption([IntPtr]::Zero,39,[IntPtr]::Zero,0)
  [void][LEDERGInternetSettings]::InternetSetOption([IntPtr]::Zero,37,[IntPtr]::Zero,0)
}

function Enable-LedergRoute {
  New-Item -ItemType Directory -Path $Root -Force | Out-Null
  $original = Get-SavedOriginal
  $directOk = Test-Portal
  $proxyOk = Test-Portal -UseProxy

  if (-not $directOk -and $proxyOk) {
    $route = "PROXY $ProxyAddress; DIRECT"
    Write-Status '[ROUTE] Proxy is preferred; direct is the fallback.' Cyan
  } else {
    $route = "DIRECT; PROXY $ProxyAddress; DIRECT"
    Write-Status '[ROUTE] Direct is preferred; proxy is the fallback.' Green
  }

  $pac = @"
function FindProxyForURL(url, host) {
  var hosts = [
    "lederg-net.cc.cd",
    "ledmail.cc.cd",
    "lederg-core.lederg.workers.dev"
  ];
  for (var i = 0; i < hosts.length; i++) {
    if (host === hosts[i] || dnsDomainIs(host, "." + hosts[i])) {
      return "$route";
    }
  }
  return "DIRECT";
}
"@
  [System.IO.File]::WriteAllText($PacPath,$pac,(New-Object System.Text.UTF8Encoding($false)))

  $state = [ordered]@{
    version=2; original=$original; checkedAt=(Get-Date).ToUniversalTime().ToString('o')
    directReachable=[bool]$directOk; proxyReachable=[bool]$proxyOk
    route=$route; proxyAddress=$ProxyAddress; pacPath=$PacPath
  }
  [System.IO.File]::WriteAllText($StatePath,($state | ConvertTo-Json -Depth 8),(New-Object System.Text.UTF8Encoding($false)))

  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($InternetSettingsPath)
  $pacUrl = 'file:///' + ($PacPath -replace '\\','/')
  $key.SetValue('AutoConfigURL',$pacUrl,[Microsoft.Win32.RegistryValueKind]::String)
  $key.SetValue('AutoDetect',0,[Microsoft.Win32.RegistryValueKind]::DWord)
  $key.SetValue('ProxyEnable',0,[Microsoft.Win32.RegistryValueKind]::DWord)
  $key.Flush(); $key.Close()
  Refresh-InternetSettings

  Write-Status ''
  Write-Status '[OK] LEDERG NET routing is enabled.' Green
  Write-Status ("[CHECK] Direct: " + $(if ($directOk) {'ONLINE'} else {'FAILED'}))
  Write-Status ("[CHECK] Proxy:  " + $(if ($proxyOk) {'ONLINE'} else {'FAILED'}))
  Write-Status ("[PAC] " + $PacPath)
  Write-Status '[SCOPE] Only LEDERG NET, LEDERG MAIL and LEDERG CORE use this route.'
  Write-Status '[SCOPE] All other websites keep their normal direct connection.'
  if (-not $proxyOk) { Write-Status '[WARN] Proxy check failed. PAC still keeps both route options.' Yellow }
}

function Disable-LedergRoute {
  $saved = $null
  if (Test-Path -LiteralPath $StatePath) {
    try { $saved = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json } catch {}
  }
  $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($InternetSettingsPath)
  if ($saved -and $saved.original) {
    foreach ($property in $saved.original.PSObject.Properties) {
      $entry = $property.Value
      if ($entry.exists) {
        $kind = [Microsoft.Win32.RegistryValueKind]$entry.kind
        $key.SetValue($property.Name,$entry.value,$kind)
      } else {
        $key.DeleteValue($property.Name,$false)
      }
    }
    Write-Status '[OK] Previous Windows proxy settings have been restored.' Green
  } else {
    $currentPac = [string]$key.GetValue('AutoConfigURL','')
    if ($currentPac -match 'LEDERG[\\/]NET-RU') { $key.DeleteValue('AutoConfigURL',$false) }
    Write-Status '[OK] LEDERG PAC setting removed. Other proxy values were left unchanged.' Green
  }
  $key.Flush(); $key.Close()
  Refresh-InternetSettings
  if (Test-Path -LiteralPath $StatePath) { Remove-Item -LiteralPath $StatePath -Force }
  Write-Status '[DONE] LEDERG NET routing is disabled.'
}

if ($Action -eq 'menu') {
  Clear-Host
  Write-Status '===============================================' DarkRed
  Write-Status '             LEDERG NET / RU ROUTE' Red
  Write-Status '===============================================' DarkRed
  Write-Status ''
  Write-Status '1. Enable smart LEDERG routing'
  Write-Status '2. Disable LEDERG routing and restore settings'
  Write-Status '3. Exit'
  $choice = Read-Host 'Select'
  if ($choice -eq '1') { $Action='on' }
  elseif ($choice -eq '2') { $Action='off' }
  else { exit 0 }
}

try {
  if ($Action -eq 'off') { Disable-LedergRoute; exit 0 }
  Enable-LedergRoute
  exit 0
} catch {
  Write-Status ('[ERROR] ' + $_.Exception.Message) Red
  exit 1
}
