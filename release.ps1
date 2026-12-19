# Memloom 双轨自动化发版与多平台离线分发脚本（Windows PowerShell，支持任意目录通过绝对路径调用）
# 用法:
#   E:\project\maple\memloom\release.ps1                                   # 默认 split：浏览器授权直发 npm + 推标签触发 GitHub Release
#   E:\project\maple\memloom\release.ps1 -Version patch                    # 自动递增修订号、同步全仓 8 处版本号、发 npm + 打新 tag
#   E:\project\maple\memloom\release.ps1 -DirectGh -Retag                  # 直传本地 8 个离线包到 GitHub Release（无需等 Actions）
#   E:\project\maple\memloom\release.ps1 -Mode github                      # 纯 GitHub Release 分发（不发 npm）
#   E:\project\maple\memloom\release.ps1 -Mode npm-only                    # 仅发 npm（浏览器一键授权），不推 Git 标签
#   E:\project\maple\memloom\release.ps1 -Mode pack                        # 仅本地校验并输出 dist\release\*.zip 与 dist\release-npm\*.tgz
#   E:\project\maple\memloom\release.ps1 -Mode check                       # 发版前只读体检
#   E:\project\maple\memloom\release.ps1 -DryRun                           # 全流程演练
# R12 防线：split/github 默认等待 CI；缺 gh CLI 拒绝盲发 npm；Release SHA256SUMS.txt 全资产核验后才发 npm。
# 应急开关：-NoWaitCi / -SkipReleaseVerify（不建议日常使用）。
param(
    [ValidateSet("split", "github", "github-only", "npm-only", "pack", "check", "ci", "local")]
    [string]$Mode = "split",
    [string]$Version = "",
    [ValidateSet("core", "full", "none")]
    [string]$TestScope = "core",
    [switch]$DryRun,
    [switch]$SkipTests,
    [switch]$SkipGit,
    [switch]$WaitCi,
    [switch]$NoWaitCi,
    [switch]$SkipReleaseVerify,
    [switch]$DirectGh,
    [switch]$Retag,
    [switch]$AllowDirty,
    [switch]$KeepDist,
    [string]$Otp = "",
    [string]$Registry = "https://registry.npmjs.org/"
)

$ErrorActionPreference = "Stop"
$argsList = @("scripts/release.mjs", "--mode", $Mode, "--test-scope", $TestScope, "--registry", $Registry)
if ($Version)    { $argsList += @("--version", $Version) }
if ($DryRun)     { $argsList += "--dry-run" }
if ($SkipTests)  { $argsList += "--skip-tests" }
if ($SkipGit)    { $argsList += "--skip-git" }
if ($WaitCi)     { $argsList += "--wait-ci" }
if ($NoWaitCi)   { $argsList += "--no-wait-ci" }
if ($SkipReleaseVerify) { $argsList += "--skip-release-verify" }
if ($DirectGh)   { $argsList += "--direct-gh" }
if ($Retag)      { $argsList += "--retag" }
if ($AllowDirty) { $argsList += "--allow-dirty" }
if ($KeepDist)   { $argsList += "--keep-dist" }
if ($Otp)        { $argsList += @("--otp", $Otp) }

Push-Location $PSScriptRoot
try {
    & node @argsList
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
