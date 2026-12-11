param(
  [ValidateSet('menu','on','off')][string]$Action = 'menu',
  [ValidateSet('uk','en','ru')][string]$Language = 'ru'
)
$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot 'LEDERG-NET-ACCELERATION.ps1'
if (-not (Test-Path -LiteralPath $target)) { throw 'LEDERG NET Acceleration manager not found.' }
& $target -Action $Action -Language $Language
exit $LASTEXITCODE
