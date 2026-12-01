$ErrorActionPreference = "Stop"
$taskRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
Set-Location -LiteralPath $taskRoot
$taskTailscale = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
if (-not (Test-Path -LiteralPath $taskTailscale)) { throw 'Install Tailscale as administrator and sign in first.' }
$taskStatus = (& $taskTailscale status --json | ConvertFrom-Json)
if ($taskStatus.BackendState -ne 'Running') { throw 'Sign in to Tailscale first, then run this script again.' }
$taskHostName = $taskStatus.Self.DNSName.TrimEnd('.')
if (-not $taskHostName) { throw 'Tailscale has not assigned a DNS name yet.' }
$taskOrigin = 'https://' + $taskHostName
$taskEnvPath = Join-Path $taskRoot '.env'
$taskEnvText = if (Test-Path -LiteralPath $taskEnvPath) { Get-Content -LiteralPath $taskEnvPath -Raw } else { '' }
if ($taskEnvText -match '(?m)^WORKBENCH_ALLOWED_ORIGINS=') {
  $taskEnvText = $taskEnvText -replace '(?m)^WORKBENCH_ALLOWED_ORIGINS=.*$', ('WORKBENCH_ALLOWED_ORIGINS=' + $taskOrigin)
} else { $taskEnvText += "`nWORKBENCH_ALLOWED_ORIGINS=$taskOrigin`n" }
[System.IO.File]::WriteAllText($taskEnvPath, $taskEnvText, (New-Object System.Text.UTF8Encoding($false)))
docker compose up -d --no-build
if ($LASTEXITCODE -ne 0) { throw 'Could not start Docker host.' }
& $taskTailscale serve --bg http://127.0.0.1:3100
if ($LASTEXITCODE -ne 0) { throw 'Follow the Tailscale HTTPS setup link, then run this script again.' }
Write-Output "Shared workbench: $taskOrigin"
Write-Output 'Only devices permitted by your tailnet can access this address. Keep this host and Docker online.'
