$ErrorActionPreference = "Stop"

$Root = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")
Set-Location -LiteralPath $Root

if (Test-Path -LiteralPath (Join-Path $Root "deploy\local-host.json")) {
  & (Join-Path $PSScriptRoot "start-shared-host.ps1")
  exit $LASTEXITCODE
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Host "npm was not found. Please install Node.js 20 LTS or newer."
  Read-Host "Press Enter to exit"
  exit 1
}

if (-not (Test-Path -LiteralPath (Join-Path $Root "node_modules"))) {
  Write-Host "First launch: installing dependencies..."
  npm ci
}

if (-not (Test-Path -LiteralPath (Join-Path $Root "dist\server\src\index.js"))) {
  Write-Host "Build output not found: building app..."
  npm run build
}

Write-Host "Starting Museum Device Workbench..."
npm run start:open
