<#
.SYNOPSIS
  Safe staging instance manager: dsh plugin dev without touching D:\dsh.
.EXAMPLE
  .\staging.ps1 prepare -VersionId rc5 -Variant min
  .\staging.ps1 up -VersionId rc5 -Variant min
  .\staging.ps1 smoke -VersionId rc5 -Variant min
  .\staging.ps1 down -VersionId rc5 -Variant min
#>
param(
  [Parameter(Mandatory=$true)][ValidateSet('prepare','up','down','status','smoke')][string]$Action,
  [string]$VersionId = 'live',
  [string]$Variant = 'copy',
  [int]$Port = 0
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repo = Split-Path $MyInvocation.MyCommand.Path -Parent | Split-Path -Parent
$matrix = Get-Content -Raw (Join-Path $repo 'dev\matrix.json') | ConvertFrom-Json
$stage = $matrix.stageRoot
$ver = $matrix.versions | Where-Object id -eq $VersionId
$var = $matrix.variants | Where-Object id -eq $Variant
if (-not $ver -or -not $var) { throw "unknown VersionId/Variant: $VersionId/$Variant" }
$key = "$VersionId-$Variant"
if (-not $Port) { $Port = [int]$matrix.ports.$key }
if (-not $Port) { throw "no port configured for $key (pass -Port)" }
if ($matrix.forbiddenPorts -contains $Port) { throw "port $Port is a REAL instance port" }

$stageHome = Join-Path $stage "homes\$key"
$profileName = "stage-$key"
$profile = Join-Path $stageHome "profiles\$profileName"
$tool = Join-Path $stage "tools\$($ver.version)"
$cli = Join-Path $tool 'node_modules\@deepseek-ai\dsh\lib\bin.js'
$logs = Join-Path $stage 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs "$key-$Port.log"

function Assert-Isolated {
  $rp = Resolve-Path $stageHome -ErrorAction SilentlyContinue
  $h = if ($rp) { [string]$rp } else { [string]$stageHome }
  if (-not $h -or $h -eq $matrix.realHome -or $h -like "$($matrix.realHome)\*") { throw "refusing to touch real home" }
}

function Get-Cli {
  # The desktop CLI is the same DSH version the live GUI runs — reuse it, so a
  # staging cell needs no separate install. Fall back to the pinned npm version
  # only if the desktop runtime is not present.
  if ($ver.cli -eq 'desktop-or-npm') {
    $exe = 'C:\Users\Duong_Bao\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd'
    if (Test-Path $exe) { return @{ File = $exe; Args = @() } }
  }
  if (-not (Test-Path $cli)) {
    New-Item -ItemType Directory -Force $tool | Out-Null
    Push-Location $tool
    try { pnpm add "@deepseek-ai/dsh@$($ver.version)" --ignore-scripts } finally { Pop-Location }
  }
  return @{ File = 'node'; Args = @("`"$cli`"") }
}

function Dsh([string[]]$arguments) {
  $c = Get-Cli
  $env:DSH_HOME = $stageHome
  & $c.File @($c.Args + $arguments)
  if ($LASTEXITCODE -ne 0) { throw "dsh exited $LASTEXITCODE : $($arguments -join ' ')" }
}

function Install-Plugin {
  if ($var.plugin -eq 'dev' -or $env:DSH_STAGE_LINK -eq '1') {
    $spec = $matrix.plugin.devSpec
  } else {
    $j = Invoke-RestMethod -Uri $matrix.plugin.publishIndex -TimeoutSec 30
    $entry = $j.plugins | Where-Object name -eq $matrix.plugin.name | Select-Object -First 1
    $v = $entry.versions | Select-Object -First 1
    $spec = "git+$($v.source.url)#$($v.source.commit)"
  }
  $pkg = Get-Content -Raw "$profile\package.json" | ConvertFrom-Json
  $deps = @{}
  if ($pkg.dependencies) { $pkg.dependencies.PSObject.Properties | ForEach-Object { $deps[$_.Name] = $_.Value } }
  $deps[$matrix.plugin.name] = $spec
  $pkg | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]$deps) -Force
  $bundles = @($pkg.dsh.profile.bundles) + @($matrix.plugin.name)
  $pkg.dsh.profile.bundles = $bundles
  if ($var.PSObject.Properties.Name -contains 'extraBundles') { $pkg.dsh.profile.bundles = @($bundles) + @($var.extraBundles) }
  [IO.File]::WriteAllText("$profile\package.json", ($pkg | ConvertTo-Json -Depth 12), (New-Object Text.UTF8Encoding($false)))
  Push-Location $profile
  try { pnpm install --ignore-scripts } finally { Pop-Location }
}

switch ($Action) {
  'prepare' {
    Assert-Isolated
    New-Item -ItemType Directory -Force "$stageHome\profiles" | Out-Null
    if (Test-Path 'D:\dsh\.credentials.yaml') { Copy-Item 'D:\dsh\.credentials.yaml' "$stageHome\.credentials.yaml" -Force }
    if (-not (Test-Path $profile)) {
      Dsh @('--profile', $profileName, '--from-default-profile', 'web', '--dump-config') | Out-Null
    }
    # apply variant bundle list
    $pkg = Get-Content -Raw "$profile\package.json" | ConvertFrom-Json
    if ($var.bundles -eq '@mirror') {
      $live = Get-Content -Raw 'D:\dsh\profiles\web\package.json' | ConvertFrom-Json
      $bundles = @($live.dsh.profile.bundles)
    } else { $bundles = @($var.bundles) }
    $deps = @{}
    if ($var.bundles -eq '@mirror') {
      $livePkg = Get-Content -Raw 'D:\dsh\profiles\web\package.json' | ConvertFrom-Json
      # Mirror the complete live dependency set, converting link:/file:/github:
      # specs to absolute paths so pnpm resolves them from the staged profile.
      if ($livePkg.dependencies) { $livePkg.dependencies.PSObject.Properties | ForEach-Object {
        $name = $_.Name; $v = [string]$_.Value
        if ($name -eq $matrix.plugin.name) { return }
        if ($v -like 'link:*' -or $v -like 'file:*') {
          $target = $v -replace '^(link|file):', ''
          if ($target -notmatch '^[A-Za-z]:') { $target = Join-Path 'D:\dsh\profiles\web' $target }
          $deps[$name] = "file:$($target -replace '/', '\')"
        } else { $deps[$name] = $v }
      } }
    } elseif ($pkg.dependencies) { $pkg.dependencies.PSObject.Properties | ForEach-Object { $deps[$_.Name] = $_.Value } }
    $pkg.dependencies = [pscustomobject]$deps
    $pkg.dsh.profile.bundles = $bundles
    $pkg.name = "dsh-profile-$key"
    [IO.File]::WriteAllText("$profile\package.json", ($pkg | ConvertTo-Json -Depth 12), (New-Object Text.UTF8Encoding($false)))
    Push-Location $profile
    try { pnpm install --ignore-scripts } finally { Pop-Location }
    Install-Plugin
    Dsh @('--profile', $profileName, '--dump-config') | Out-File "$logs\$key-dump.yml"
    Write-Host "PREPARED $key; check $logs\$key-dump.yml"
  }
  'up' {
    Assert-Isolated
    $existing = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
    if ($existing) { throw "port $Port busy (PID $($existing[0].OwningProcess))" }
    $c = Get-Cli
    $env:DSH_HOME = $stageHome
    $args = @($c.Args + @('--profile', $profileName, '--no-open', '--host', '127.0.0.1', '--port', "$Port"))
    $p = Start-Process -FilePath $c.File -ArgumentList $args -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru
    [IO.File]::WriteAllText("$logs\$key.pid", [string]$p.Id)
    $ok = $false
    for ($i=0; $i -lt 60; $i++) {
      Start-Sleep -Milliseconds 500
      $text = if (Test-Path $log) { Get-Content -Raw $log } else { '' }
      if ($text -match 'token=(\S+)') {
        try {
          $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/?token=$($Matches[1])" -UseBasicParsing -TimeoutSec 2
          if ($r.StatusCode -eq 200) { $ok = $true; [IO.File]::WriteAllText("$logs\$key.token", $Matches[1]); break }
        } catch {}
      }
    }
    if (-not $ok) { throw "boot failed; see $log and $log.err" }
    Write-Host "UP $key http://127.0.0.1:$Port/"
  }
  'down' {
    Assert-Isolated
    $pids = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
    foreach ($p in $pids) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue; Write-Host "stopped PID $p" }
    Remove-Item "$logs\$key.pid","$logs\$key.token" -ErrorAction SilentlyContinue
  }
  'status' {
    Assert-Isolated
    $listen = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    $tok = if (Test-Path "$logs\$key.token") { Get-Content "$logs\$key.token" } else { '' }
    $code = 'down'
    if ($tok) { try { $code = (Invoke-WebRequest -Uri "http://127.0.0.1:$Port/?token=$tok" -UseBasicParsing -TimeoutSec 3).StatusCode } catch { $code = "err: $($_.Exception.Message)" } }
    Write-Host "$key port=$Port http=$code pid=$($listen[0].OwningProcess)"
  }
  'smoke' {
    Assert-Isolated
    $tok = Get-Content "$logs\$key.token" -ErrorAction Stop
    & node (Join-Path $repo 'dev\smoke.mjs') --port $Port --token $tok --key $key
    if ($LASTEXITCODE -ne 0) { throw "smoke failed ($LASTEXITCODE)" }
  }
}



