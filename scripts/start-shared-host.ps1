$ErrorActionPreference = "Stop"
$taskRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
Set-Location -LiteralPath $taskRoot
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw "Please install Docker Desktop first." }
docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Start Docker Desktop, then try again." }
docker compose up -d --no-build
if ($LASTEXITCODE -ne 0) { throw "Run docker compose up -d --build to build the shared host." }
Start-Process 'http://127.0.0.1:3100'
