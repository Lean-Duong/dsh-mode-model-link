<#
.SYNOPSIS
  Install/update the dsh-plugin-dev-rig skill into a DSH home.
.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\skills\dsh-plugin-dev-rig\deploy.ps1
#>
param([string]$DshHome = $env:DSH_HOME)
$ErrorActionPreference = 'Stop'
if (-not $DshHome -or -not (Test-Path $DshHome)) { throw "DSH_HOME not set or missing: $DshHome" }
$source = Split-Path $MyInvocation.MyCommand.Path -Parent
$target = Join-Path $DshHome 'skills\dsh-plugin-dev-rig'
New-Item -ItemType Directory -Force $target | Out-Null
Copy-Item (Join-Path $source 'SKILL.md') (Join-Path $target 'SKILL.md') -Force
Write-Host "Installed skill at $target"
