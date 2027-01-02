# verify.ps1 -- полная проверка перед коммитом (Windows PowerShell/pwsh).
#   pwsh -ExecutionPolicy Bypass -File .\verify.ps1
# Синтаксис всех JS + юнит-тесты + версия manifest == версия popup.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ext = Join-Path $root 'vk-photo-swap-extension'

Write-Host '== syntax check =='
$bad = 0
Get-ChildItem "$ext\*.js" | ForEach-Object {
  node --check $_.FullName
  if ($LASTEXITCODE -ne 0) { Write-Host "  FAIL $($_.Name)"; $bad++ }
  else { Write-Host "  ok $($_.Name)" }
}
if ($bad -gt 0) { exit 1 }

Write-Host '== tests =='
Set-Location $root
node --test tests/
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host '== module scope check =='
# Регрессия 0.9.17: top-level const/let в модулях MAIN world не видны другим
# content scripts Chrome (свой лексический скоуп на скрипт). Только var.
# Проверяем ровно список MAIN-world модулей: lib у них общий, background —
# одиночный service worker, bridge — свой isolated world.
$sc = 0
$mods = 'state','ui','hook','flow','viewer','everywhere','boot'
foreach ($name in $mods) {
  Select-String -Path (Join-Path $ext "$name.js") -Pattern '^  (const|let) ' | ForEach-Object {
    Write-Host "  FAIL $($_.Filename):$($_.LineNumber) -> var"; $sc++
  }
}
if ($sc -gt 0) { exit 1 }
Write-Host '  ok'

Write-Host '== vk-global collision check =='
# Регрессия 0.9.18: top-level function/var попадают на window и затирают
# глобалы самой ВК (flow.js объявил function vkApi -> window.vkApi -> VK
# core_spa умерло на vkApi.setApiConfig). Имена объявлений не должны
# пересекаться с известными глобалами ВК.
$vkGlobals = 'vkApi','vkRouter','vkElements','vkPortal','vkUx','vk','VK','Modules','Editor','LocationHash','window','history','location','fetch','open','send','close','name','top','parent','status','length'
$cc = 0
foreach ($name in $mods) {
  Select-String -Path (Join-Path $ext "$name.js") -Pattern '^(?:  )?(?:async )?(?:function|class) (\w+)|^  (?:var|const|let) (\w+)' | ForEach-Object {
    $decl = if ($_.Matches[0].Groups[1].Value) { $_.Matches[0].Groups[1].Value } else { $_.Matches[0].Groups[2].Value }
    if ($vkGlobals -contains $decl) { Write-Host "  FAIL $name.js: '$decl' collides with a VK global"; $cc++ }
  }
}
if ($cc -gt 0) { exit 1 }
Write-Host '  ok'

Write-Host '== version consistency =='
$mv = (Get-Content "$ext\manifest.json" -Raw | ConvertFrom-Json).version
$ph = [IO.File]::ReadAllText("$ext\popup.html", [Text.Encoding]::UTF8)
if ($ph -notmatch [regex]::Escape($mv)) {
  Write-Host "  FAIL manifest=$mv, popup.html не совпадает"
  exit 1
}
Write-Host "  ok $mv"

# RequestCache enum: 'no-vkStore' после разбивки ронял avatarStale (0.9.22).
Write-Host '== request-cache enum check =='
$validCache = @('default', 'no-store', 'reload', 'force-cache', 'only-if-cached')
$rc = 0
Select-String -Path "$ext\*.js" -Pattern "cache:\s*'([^']*)'" | ForEach-Object {
  $val = $_.Matches[0].Groups[1].Value
  if ($validCache -notcontains $val) {
    Write-Host "  FAIL $($_.Filename):$($_.LineNumber): cache: '$val' — не RequestCache"
    $rc++
  }
}
if ($rc -gt 0) { exit 1 }
Write-Host '  ok'
Write-Host '== all green =='