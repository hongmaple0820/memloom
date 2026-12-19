<#
.SYNOPSIS
Memloom 一键发版 + 双托管部署（GitHub Pages + Cloudflare Pages / 自定义域名）。
#>
param(
    [ValidateSet("split", "github", "github-only", "npm-only", "pack", "check", "ci", "local")]
    [string]$Mode = "split",
    [string]$Version = "",
    [string]$Domain = "",
    [string]$PagesDomain = "",
    [switch]$DryRun,
    [switch]$SkipTests,
    [switch]$AllowDirty,
    [switch]$DirectGh,
    [switch]$NoWaitCi,
    [switch]$SkipReleaseVerify
)

$ErrorActionPreference = "Stop"
$releaseScript = Join-Path $PSScriptRoot "release.ps1"
$deployScript = Join-Path $PSScriptRoot "deploy-site.ps1"

Write-Host "`n=== [1/2] 发版 $Mode ==="
& $releaseScript -Mode $Mode -Version $Version -DryRun:$DryRun -SkipTests:$SkipTests -AllowDirty:$AllowDirty -DirectGh:$DirectGh -NoWaitCi:$NoWaitCi -SkipReleaseVerify:$SkipReleaseVerify
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n=== [2/2] 双托管部署 ==="
& $deployScript -Target both -Project memloom -Domain $Domain -PagesDomain $PagesDomain -DryRun:$DryRun
exit $LASTEXITCODE
