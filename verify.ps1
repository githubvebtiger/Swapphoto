# verify.ps1 -- полная проверка перед коммитом (Windows, pwsh).
#   pwsh -ExecutionPolicy Bypass -File .\verify.ps1
# Синтаксис всех JS + юнит-тесты + версия manifest == версия popup.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$ext = Join-Path $root 'vk-photo-swap-extension'

Write-Host '== syntax check ==' -ForegroundColor Cyan
$bad = 0
Get-ChildItem "$ext\*.js" | ForEach-Object {
  node --check $_.FullName
  if ($LASTEXITCODE -ne 0) { Write-Host "  FAIL $($_.Name)" -ForegroundColor Red; $bad++ }
  else { Write-Host "  ok $($_.Name)" }
}
if ($bad -gt 0) { exit 1 }

Write-Host '== tests ==' -ForegroundColor Cyan
Set-Location $root
node --test tests/
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host '== version consistency ==' -ForegroundColor Cyan
$mv = (Get-Content "$ext\manifest.json" -Raw | ConvertFrom-Json).version
$ph = Get-Content "$ext\popup.html" -Raw
if ($ph -notmatch ("v" + [regex]::Escape($mv))) {
  Write-Host "  FAIL manifest=$mv, popup.html не совпадает" -ForegroundColor Red
  exit 1
}
Write-Host "  ok $mv"
Write-Host '== all green ==' -ForegroundColor Green