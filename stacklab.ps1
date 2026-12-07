$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$port = if ($env:PORT) { $env:PORT } else { '4175' }
if ($port -notmatch '^[1-9][0-9]{0,4}$' -or [int]$port -gt 65535) { throw 'Choose a PORT between 1 and 65535.' }
$url = "http://127.0.0.1:$port"
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or [int](node -p "process.versions.node.split('.')[0]") -lt 20) { throw 'Install Node.js 20 or newer from https://nodejs.org and reopen Stacklab.' }
if (-not (Test-Path node_modules/pg)) { Write-Host 'Installing packages...'; npm ci --no-audit --no-fund }
if (-not $env:DATABASE_URL) {
  $db = Test-NetConnection 127.0.0.1 -Port 5432 -InformationLevel Quiet -WarningAction SilentlyContinue
  if (-not $db -and (Get-Command docker -ErrorAction SilentlyContinue)) { docker compose up -d postgres | Out-Host; for ($i=0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; if (Test-NetConnection 127.0.0.1 -Port 5432 -InformationLevel Quiet -WarningAction SilentlyContinue) { $db=$true; break } } }
  if (-not $db) { throw 'PostgreSQL is not running. Start Docker Desktop, then run: docker compose up -d postgres' }
}
Write-Host "Starting Stacklab at $url. Press Ctrl+C here to stop."
$job = Start-Job -ScriptBlock { param($root,$port) Set-Location $root; $env:PORT=$port; node server.mjs } -ArgumentList $PSScriptRoot,$port
try { for ($i=0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 200; try { Invoke-WebRequest "$url/favicon.svg" -UseBasicParsing -TimeoutSec 1 | Out-Null; Start-Process $url; Wait-Job $job; break } catch {} } } finally { Stop-Job $job -ErrorAction SilentlyContinue; Remove-Job $job -Force -ErrorAction SilentlyContinue }
