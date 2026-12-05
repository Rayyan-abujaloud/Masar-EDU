$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Install Docker Desktop and start it first.' }
docker info --format '{{.OSType}}'
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop with Linux containers first.' }
docker build -t masar-studio-runner:1 .\runner
if ($LASTEXITCODE -ne 0) { throw 'Docker image build failed.' }
Write-Host 'Runner ready. Stop Live Server and run: node runner.cjs'
