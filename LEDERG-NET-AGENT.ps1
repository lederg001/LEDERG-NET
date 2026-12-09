param(
  [switch]$Background
)
$ErrorActionPreference = 'Stop'
$ApiBase = 'https://ledmail.cc.cd'
$StateDir = Join-Path $env:LOCALAPPDATA 'LEDERG\NET-Agent'
$TokenFile = Join-Path $StateDir 'agent-token.dpapi'
$TaskName = 'LEDERG NET Resource Agent'
New-Item -ItemType Directory -Force -Path $StateDir | Out-Null

function Get-AgentToken {
  if (-not (Test-Path $TokenFile)) { return $null }
  try {
    $secure = Get-Content -Raw -Path $TokenFile | ConvertTo-SecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  } catch { return $null }
}

function Get-MachineInfo {
  $os = Get-CimInstance Win32_OperatingSystem
  $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
  $gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1
  $gpuRam = 0
  if ($gpu -and $gpu.AdapterRAM) { $gpuRam = [int][Math]::Min(2097152, [Math]::Floor([double]$gpu.AdapterRAM / 1MB)) }
  $ollamaReady = $false
  $ollamaModels = @()
  try {
    $ollama = Invoke-RestMethod -Method Get -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
    $ollamaReady = $true
    if ($ollama.models) { $ollamaModels = @($ollama.models | Select-Object -First 8 | ForEach-Object { [string]$_.name }) }
  } catch {}
  return @{
    name = $env:COMPUTERNAME
    hostname = $env:COMPUTERNAME
    os = [string]$os.Caption
    architecture = [string]$env:PROCESSOR_ARCHITECTURE
    cpuCores = [int]$env:NUMBER_OF_PROCESSORS
    memoryTotalMb = [int][Math]::Max(0, [Math]::Floor([double]$os.TotalVisibleMemorySize / 1024))
    memoryAvailableMb = [int][Math]::Max(0, [Math]::Floor([double]$os.FreePhysicalMemory / 1024))
    gpuName = if ($gpu) { [string]$gpu.Name } else { '' }
    gpuMemoryMb = $gpuRam
    capabilities = @{ localModelServer = $ollamaReady; localModels = $ollamaModels }
    version = '1.0.0'
  }
}

$AgentToken = Get-AgentToken
if (-not $AgentToken) {
  if ($Background) { exit 0 }
  Write-Host ''
  Write-Host 'LEDERG NET — первое подключение Windows-узла' -ForegroundColor Red
  Write-Host 'Код создаётся в админ-панели LEDERG NET и действует 15 минут.'
  $PairingCode = Read-Host 'Введи одноразовый код подключения'
  if ([string]::IsNullOrWhiteSpace($PairingCode)) { Write-Host 'Код не введён.' -ForegroundColor Yellow; exit 2 }
  $body = @{ pairingCode = $PairingCode.Trim(); info = (Get-MachineInfo) } | ConvertTo-Json -Depth 5
  try {
    $enrollment = Invoke-RestMethod -Method Post -Uri ($ApiBase + '/api/agent/enroll') -ContentType 'application/json' -Body $body -TimeoutSec 20
    if (-not $enrollment.ok -or -not $enrollment.agentToken) { throw 'Сервер не выдал токен узла.' }
    $AgentToken = [string]$enrollment.agentToken
    ConvertTo-SecureString $AgentToken -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -Path $TokenFile -Encoding ASCII
    $AgentId = [string]$enrollment.agentId
    Write-Host ('Узел подключён: ' + $AgentId) -ForegroundColor Green
    $auto = Read-Host 'Добавить запуск агента при входе в Windows? (Y/N)'
    if ($auto -match '^(Y|YES|Д|ДА)$') {
      $scriptPath = Join-Path $StateDir 'LEDERG-NET-AGENT.ps1'
      if ([IO.Path]::GetFullPath($PSCommandPath) -ne [IO.Path]::GetFullPath($scriptPath)) { Copy-Item -Force $PSCommandPath $scriptPath }
      $action = 'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $scriptPath + '" -Background'
      & schtasks.exe /Create /SC ONLOGON /TN $TaskName /TR $action /F | Out-Null
      Write-Host 'Автозапуск текущего пользователя зарегистрирован.' -ForegroundColor Green
    }
  } catch {
    Write-Host ('Не удалось подключить узел: ' + $_.Exception.Message) -ForegroundColor Red
    exit 3
  }
}

Write-Host ''
Write-Host 'LEDERG NET Resource Agent запущен.' -ForegroundColor Red
Write-Host 'Передаются только характеристики устройства и heartbeat. Удалённые команды не выполняются.'
while ($true) {
  try {
    $info = Get-MachineInfo
    $processor = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'" -ErrorAction SilentlyContinue
    $cpuLoad = 0
    if ($processor) { $cpuLoad = [double]$processor.PercentProcessorTime }
    $payload = @{
      cpuLoad = $cpuLoad
      memoryTotalMb = $info.memoryTotalMb
      memoryAvailableMb = $info.memoryAvailableMb
      gpuName = $info.gpuName
      gpuMemoryMb = $info.gpuMemoryMb
      capabilities = $info.capabilities
      version = $info.version
    } | ConvertTo-Json -Depth 5
    Invoke-RestMethod -Method Post -Uri ($ApiBase + '/api/agent/heartbeat') -Headers @{ Authorization = ('Bearer ' + $AgentToken) } -ContentType 'application/json' -Body $payload -TimeoutSec 15 | Out-Null
    Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] LEDERG NET ONLINE · CPU ' + [Math]::Round($cpuLoad) + '% · RAM free ' + $info.memoryAvailableMb + ' MB')
  } catch {
    Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] heartbeat retry: ' + $_.Exception.Message) -ForegroundColor Yellow
  }
  Start-Sleep -Seconds 60
}
