$ErrorActionPreference = "Stop"
$taskRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
Set-Location -LiteralPath $taskRoot
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw "Please install Docker Desktop first." }
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Start Docker Desktop, then try again." }
$taskMarker = Join-Path $taskRoot 'deploy\local-host.json'
if ((Test-Path -LiteralPath $taskMarker) -and ((Get-Content -LiteralPath $taskMarker -Raw | ConvertFrom-Json).remoteTransport -eq 'docker-tailscale')) {
  docker compose -f compose.yaml -f compose.tailscale.yaml up -d --no-build
} else { docker compose up -d --no-build }
if ($LASTEXITCODE -ne 0) { throw "Run docker compose up -d --build to build the shared host." }
Start-Process 'http://127.0.0.1:3100'
