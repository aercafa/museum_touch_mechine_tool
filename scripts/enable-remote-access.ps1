$ErrorActionPreference = "Stop"
$taskRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
Set-Location -LiteralPath $taskRoot
$taskCompose = @('compose', '-f', 'compose.yaml', '-f', 'compose.tailscale.yaml')
& docker @taskCompose up -d --no-build
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop first, or build the workbench image.' }
$taskStatusText = & docker @taskCompose exec -T tailscale tailscale status --json
if ($LASTEXITCODE -ne 0) { throw 'Tailscale is still starting. Try again shortly.' }
$taskStatus = $taskStatusText | ConvertFrom-Json
if ($taskStatus.BackendState -ne 'Running') {
  if ($taskStatus.AuthURL) { Write-Output $taskStatus.AuthURL }
  & docker @taskCompose logs --tail 12 tailscale
  throw 'Open the authentication link yourself, authorize this host, then run this script again.'
}
$taskHostName = $taskStatus.Self.DNSName.TrimEnd('.')
if (-not $taskHostName) { throw 'Tailscale has not assigned a DNS name yet.' }
$taskOrigin = 'https://' + $taskHostName
$taskEnvPath = Join-Path $taskRoot '.env'
$taskEnvText = if (Test-Path -LiteralPath $taskEnvPath) { Get-Content -LiteralPath $taskEnvPath -Raw } else { '' }
foreach ($taskKey in @('WORKBENCH_ALLOWED_ORIGINS','WORKBENCH_PUBLIC_URL')) {
  if ($taskEnvText -match "(?m)^$taskKey=") { $taskEnvText = $taskEnvText -replace "(?m)^$taskKey=.*$", "$taskKey=$taskOrigin" }
  else { $taskEnvText += "`n$taskKey=$taskOrigin`n" }
}
[System.IO.File]::WriteAllText($taskEnvPath, $taskEnvText, (New-Object System.Text.UTF8Encoding($false)))
& docker @taskCompose up -d --no-build workbench
if ($LASTEXITCODE -ne 0) { throw 'Could not update the host origin.' }
Write-Output "Project presentation: $taskOrigin/"
Write-Output "Project maintenance: $taskOrigin/edit"
Write-Output 'Clients must connect to the same permitted tailnet. localhost on a Mac points to the Mac itself.'