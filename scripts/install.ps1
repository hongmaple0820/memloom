param(
  [string]$Platform = "",
  [string]$Version = "latest",
  [string]$Repo = "hongmaple0820/memloom",
  [string]$ZipPath = "",
  [string]$OfflineDir = "",
  [string]$HomeDir = $HOME,
  [switch]$Yes,
  [switch]$Interactive
)

$ErrorActionPreference = "Stop"

$PlatformOrder = @("antigravity","zcode","dsh","magpie","orca","claude-code","codex","opencode","codebuddy","workbuddy")

$PlatformMap = @{
  "antigravity"      = @{ Name = "Google Antigravity"; Asset = "memloom-antigravity"; InstallDir = (Join-Path $HomeDir ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".gemini"); SourceBundle = "plugin-bundle"; Ui = "Inline MCP Apps"; Restart = $false }
  "agy"              = @{ Name = "Google Antigravity"; Asset = "memloom-antigravity"; InstallDir = (Join-Path $HomeDir ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".gemini"); SourceBundle = "plugin-bundle"; Ui = "Inline MCP Apps"; Restart = $false; Canonical = "antigravity" }
  "zcode"            = @{ Name = "ZCode (Z.ai)";       Asset = "memloom-zcode";       InstallDir = (Join-Path $HomeDir ".zcode\plugins\memloom");         AgentDir = (Join-Path $HomeDir ".zcode");  SourceBundle = "zcode-plugin";  Ui = "Native Plugin UI"; Restart = $true }
  "dsh"              = @{ Name = "DeepSeek Harness";   Asset = "memloom-dsh";         InstallDir = (Join-Path $HomeDir ".dsh\plugins\dsh-memloom-bridge"); AgentDir = (Join-Path $HomeDir ".dsh");   SourceBundle = "dsh-plugin";    Ui = "Cordis Sidebar"; Restart = $true }
  "deepseek-harness" = @{ Name = "DeepSeek Harness";   Asset = "memloom-dsh";         InstallDir = (Join-Path $HomeDir ".dsh\plugins\dsh-memloom-bridge"); AgentDir = (Join-Path $HomeDir ".dsh");   SourceBundle = "dsh-plugin";    Ui = "Cordis Sidebar"; Restart = $true; Canonical = "dsh" }
  "magpie"           = @{ Name = "Magpie";             Asset = "memloom-magpie";      InstallDir = (Join-Path $HomeDir ".config\magpie\memloom-plugin"); AgentDir = (Join-Path $HomeDir ".config\magpie"); SourceBundle = "magpie-plugin"; Ui = "Native Page"; Restart = $false }
  "orca"             = @{ Name = "Orca (Agent IDE)";   Asset = "memloom-orca";        InstallDir = (Join-Path $HomeDir ".orca\plugins\memloom");         AgentDir = (Join-Path $HomeDir ".orca");   SourceBundle = "orca-plugin";   Ui = "Orca Panel"; Restart = $true }
  "claude-code"      = @{ Name = "Claude Code";        Asset = "memloom-claude-code"; InstallDir = (Join-Path $HomeDir ".claude\plugins\memloom");        AgentDir = (Join-Path $HomeDir ".claude"); SourceBundle = "claude-plugin"; Ui = "Browser Studio"; Restart = $false }
  "claude"           = @{ Name = "Claude Code";        Asset = "memloom-claude-code"; InstallDir = (Join-Path $HomeDir ".claude\plugins\memloom");        AgentDir = (Join-Path $HomeDir ".claude"); SourceBundle = "claude-plugin"; Ui = "Browser Studio"; Restart = $false; Canonical = "claude-code" }
  "codex"            = @{ Name = "OpenAI Codex";       Asset = "memloom-codex";       InstallDir = (Join-Path $HomeDir ".codex\plugins\memloom");         AgentDir = (Join-Path $HomeDir ".codex");  SourceBundle = "codex-plugin";  Ui = "Browser Studio"; Restart = $true }
  "opencode"         = @{ Name = "OpenCode";           Asset = "memloom-opencode";    InstallDir = (Join-Path $HomeDir ".config\opencode\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".config\opencode"); SourceBundle = "opencode-plugin"; Ui = "Browser Studio"; Restart = $true }
  "codebuddy"        = @{ Name = "CodeBuddy";          Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HomeDir ".codebuddy\plugins\memloom");     AgentDir = (Join-Path $HomeDir ".codebuddy"); SourceBundle = "codebuddy-plugin"; Ui = "Browser Studio"; Restart = $true }
  "workbuddy"        = @{ Name = "WorkBuddy";          Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HomeDir ".workbuddy\plugins\memloom");     AgentDir = (Join-Path $HomeDir ".workbuddy"); SourceBundle = "codebuddy-plugin"; Ui = "Browser Studio"; Restart = $true }
}

function Test-IsInteractive {
  try {
    return (-not [Console]::IsInputRedirected) -and (-not [Console]::IsOutputRedirected)
  } catch {
    return $false
  }
}

function Get-DetectedPlatforms {
  $found = @()
  foreach ($k in $PlatformOrder) {
    if (Test-Path $PlatformMap[$k].AgentDir) {
      $found += $k
    }
  }
  return ,$found
}

function Infer-PlatformFromZip {
  param([string]$FilePath)
  $leaf = (Split-Path -Leaf $FilePath).ToLowerInvariant()
  foreach ($k in $PlatformOrder) {
    if ($leaf.StartsWith($PlatformMap[$k].Asset.ToLowerInvariant())) {
      return $k
    }
  }
  return "antigravity"
}

function Select-PlatformsInteractive {
  $detected = Get-DetectedPlatforms
  $defaultTargets = if ($detected.Count -gt 0) { $detected } else { @("antigravity") }

  Write-Host ""
  Write-Host "============================================================" -ForegroundColor Cyan
  Write-Host "  Memloom Interactive Plugin Installer (PowerShell)" -ForegroundColor Cyan
  Write-Host "  Local-first tiered cognitive & procedural memory OS" -ForegroundColor Cyan
  Write-Host "  Author  : 鸿枫 (hongmaple) · https://scale-os.hongmaple.top/" -ForegroundColor DarkGray
  Write-Host "  Site    : https://hongmaple0820.github.io/memloom/" -ForegroundColor DarkGray
  Write-Host "  License : Memloom Community License v2.0 (artifacts free)" -ForegroundColor DarkGray
  Write-Host "============================================================" -ForegroundColor Cyan
  Write-Host ("  Home directory : {0}" -f $HomeDir) -ForegroundColor DarkGray
  Write-Host ("  Detected hosts : {0} / {1}" -f $detected.Count, $PlatformOrder.Count) -ForegroundColor DarkGray
  Write-Host "  Tip: '*' marks the default selection; press Enter to install it." -ForegroundColor DarkGray
  Write-Host ""

  for ($i = 0; $i -lt $PlatformOrder.Count; $i++) {
    $k = $PlatformOrder[$i]
    $spec = $PlatformMap[$k]
    $isDet = $detected -contains $k
    $mark = if ($defaultTargets -contains $k) { "*" } else { " " }
    $status = if ($isDet) { "[detected]" } else { "[not found]" }
    $line = "  {0} [{1}] {2,-20} ({3,-11}) {4,-11} {5}" -f $mark, ($i + 1), $spec.Name, $k, $status, $spec.Ui
    if ($isDet) {
      Write-Host $line -ForegroundColor Green
    } else {
      Write-Host $line -ForegroundColor Gray
    }
  }

  Write-Host ""
  $defLabel = ($defaultTargets -join ", ")
  Write-Host "  Enter numbers (e.g. 1,5 or 1-3), 'a'=all, 'd'=detected, 'q'=cancel,"
  $answer = Read-Host ("  or press Enter to install [{0}]" -f $defLabel)
  $trimmed = if ($null -eq $answer) { "" } else { $answer.Trim().ToLowerInvariant() }

  if (-not $trimmed -or $trimmed -eq "d" -or $trimmed -eq "detected") {
    return ,$defaultTargets
  }
  if ($trimmed -eq "q" -or $trimmed -eq "quit" -or $trimmed -eq "cancel") {
    Write-Host "Installation cancelled." -ForegroundColor Yellow
    exit 0
  }
  if ($trimmed -eq "a" -or $trimmed -eq "all") {
    return ,$PlatformOrder
  }

  $picked = New-Object System.Collections.Generic.List[string]
  foreach ($tok in ($trimmed -split '[\s,]+')) {
    if (-not $tok) { continue }
    if ($tok -match '^(\d+)-(\d+)$') {
      $s = [Math]::Max(1, [Math]::Min([int]$Matches[1], [int]$Matches[2]))
      $e = [Math]::Min($PlatformOrder.Count, [Math]::Max([int]$Matches[1], [int]$Matches[2]))
      for ($n = $s; $n -le $e; $n++) {
        $id = $PlatformOrder[$n - 1]
        if (-not $picked.Contains($id)) { $picked.Add($id) }
      }
    } elseif ($tok -match '^\d+$') {
      $n = [int]$tok
      if ($n -ge 1 -and $n -le $PlatformOrder.Count) {
        $id = $PlatformOrder[$n - 1]
        if (-not $picked.Contains($id)) { $picked.Add($id) }
      }
    } elseif ($PlatformMap.ContainsKey($tok)) {
      $sp = $PlatformMap[$tok]
      $can = if ($sp.ContainsKey("Canonical")) { $sp.Canonical } else { $tok }
      if (-not $picked.Contains($can)) { $picked.Add($can) }
    }
  }

  if ($picked.Count -eq 0) {
    Write-Host ("No valid selection recognized; falling back to [{0}]." -f $defLabel) -ForegroundColor Yellow
    return ,$defaultTargets
  }
  return ,@($picked.ToArray())
}

function Copy-InPlace {
  param([string]$SrcDir, [string]$DstDir, [string[]]$PreserveNames = @(".memloom-install.json"))
  New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
  $srcEntries = Get-ChildItem -Force -Path $SrcDir
  $srcNames = @($srcEntries | ForEach-Object { $_.Name })
  if (Test-Path $DstDir) {
    foreach ($existing in (Get-ChildItem -Force -Path $DstDir)) {
      if ($srcNames -contains $existing.Name -or $PreserveNames -contains $existing.Name) { continue }
      try {
        Remove-Item -Recurse -Force -Path $existing.FullName -ErrorAction SilentlyContinue
      } catch {}
    }
  }
  foreach ($entry in $srcEntries) {
    $dstPath = Join-Path $DstDir $entry.Name
    if ($entry.PSIsContainer) {
      Copy-InPlace -SrcDir $entry.FullName -DstDir $dstPath -PreserveNames @()
    } else {
      Copy-Item -Force -Path $entry.FullName -Destination $dstPath
    }
  }
}

function Show-VerificationHints {
  param([string]$FilePath)
  $leaf = Split-Path -Leaf $FilePath
  $dir = Split-Path -Parent $FilePath
  Write-Host ""
  Write-Host ("Verification hints for {0}:" -f $leaf) -ForegroundColor Yellow
  Write-Host ('  Windows (PS)  : Get-FileHash -Algorithm SHA256 "{0}"' -f $leaf)
  Write-Host ('  Windows (cmd) : certutil -hashfile "{0}" SHA256' -f $leaf)
  Write-Host ('  macOS / Linux : (cd "{0}" && sha256sum -c SHA256SUMS.txt)' -f $dir)
  Write-Host ('  Expected size : manifest.json -> artifacts[].size (check with: (Get-Item "{0}").Length)' -f $leaf)
  Write-Host "  Re-download the full bundle (ZIP + SHA256SUMS.txt + manifest.json):"
  Write-Host ("    https://github.com/{0}/releases" -f $Repo)
  Write-Host "  GPG / minisign signatures are on the roadmap and not yet shipped; compare the SHA-256 with the release page."
}

function Verify-ZipSha256 {
  param([string]$FilePath, [string[]]$SumsLines)
  if (-not $SumsLines -or $SumsLines.Count -eq 0) { return }
  $leaf = Split-Path -Leaf $FilePath
  $expectedLine = $SumsLines | Where-Object { $_ -match "\s$([regex]::Escape($leaf))$" } | Select-Object -First 1
  if (-not $expectedLine) {
    Write-Host ("Warning: {0} is not listed in SHA256SUMS.txt; integrity check skipped." -f $leaf) -ForegroundColor Yellow
    return
  }
  $expectedHash = ($expectedLine -split '\s+')[0].ToLowerInvariant()
  $actualHash = (Get-FileHash -Algorithm SHA256 -Path $FilePath).Hash.ToLowerInvariant()
  if ($expectedHash -ne $actualHash) {
    Write-Host ("SHA-256 mismatch for {0}: SHA256SUMS.txt says {1}, got {2}." -f $leaf, $expectedHash, $actualHash) -ForegroundColor Red
    Show-VerificationHints -FilePath $FilePath
    throw ("SHA-256 mismatch for {0}" -f $leaf)
  }
}

function Verify-ArtifactIntegrity {
  param(
    [string]$FilePath,
    [string]$ManifestPath = "",
    [string[]]$SumsLines = @()
  )
  $leaf = Split-Path -Leaf $FilePath
  if ($ManifestPath -and (Test-Path $ManifestPath)) {
    $manifest = $null
    try {
      $manifest = Get-Content -Raw -Encoding UTF8 -Path $ManifestPath | ConvertFrom-Json
    } catch {
      Write-Host ("manifest.json is malformed: {0}" -f $ManifestPath) -ForegroundColor Red
      Show-VerificationHints -FilePath $FilePath
      throw ("Malformed manifest.json: {0}" -f $ManifestPath)
    }
    $hit = $null
    if ($manifest -and $manifest.artifacts) {
      $hit = @($manifest.artifacts) | Where-Object { $_.fileName -eq $leaf } | Select-Object -First 1
    }
    if (-not $hit) {
      Write-Host ("{0} is not listed in manifest.json ({1})." -f $leaf, $ManifestPath) -ForegroundColor Red
      Write-Host "The archive may be tampered with, incomplete, or from a different release." -ForegroundColor Red
      Show-VerificationHints -FilePath $FilePath
      throw ("Artifact {0} is not listed in manifest.json" -f $leaf)
    }
    $actualSize = (Get-Item -Path $FilePath).Length
    if (($null -ne $hit.size) -and ([int64]$hit.size -ne [int64]$actualSize)) {
      Write-Host ("Size mismatch for {0}: manifest says {1} bytes, file is {2} bytes." -f $leaf, $hit.size, $actualSize) -ForegroundColor Red
      Show-VerificationHints -FilePath $FilePath
      throw ("Size mismatch for {0}" -f $leaf)
    }
    $expectedHash = ([string]$hit.sha256).ToLowerInvariant()
    $actualHash = (Get-FileHash -Algorithm SHA256 -Path $FilePath).Hash.ToLowerInvariant()
    if ($expectedHash -ne $actualHash) {
      Write-Host ("SHA-256 mismatch for {0}: manifest says {1}, got {2}." -f $leaf, $expectedHash, $actualHash) -ForegroundColor Red
      Show-VerificationHints -FilePath $FilePath
      throw ("SHA-256 mismatch for {0}" -f $leaf)
    }
    Write-Host ("Verified {0} ({1} bytes, sha256 {2}...) against manifest.json" -f $leaf, $actualSize, $actualHash.Substring(0, 12)) -ForegroundColor DarkGray
    return "manifest"
  }
  if ($SumsLines -and $SumsLines.Count -gt 0) {
    Write-Host ("Note: manifest.json not found for {0}; verifying against SHA256SUMS.txt only." -f $leaf) -ForegroundColor Yellow
    Verify-ZipSha256 -FilePath $FilePath -SumsLines $SumsLines
    return "sums"
  }
  Write-Host ("Warning: neither manifest.json nor SHA256SUMS.txt was found for {0}; integrity check skipped." -f $leaf) -ForegroundColor Yellow
  return "skipped"
}

function Get-IntegrityLabel {
  $manifestCount = @($integrityModes | Where-Object { $_ -eq "manifest" }).Count
  $sumsCount = @($integrityModes | Where-Object { $_ -eq "sums" }).Count
  $skippedCount = @($integrityModes | Where-Object { $_ -eq "skipped" }).Count
  $parts = @()
  if ($manifestCount -gt 0) { $parts += ("manifest.json size+SHA-256 x{0}" -f $manifestCount) }
  if ($sumsCount -gt 0) { $parts += ("SHA256SUMS.txt x{0}" -f $sumsCount) }
  if ($skippedCount -gt 0) { $parts += ("unverified x{0}" -f $skippedCount) }
  return ($parts -join ", ")
}

function Apply-HostHooks {
  param([string]$Canonical, [string]$InstallDir, [string]$TargetHome)
  $applied = @()
  if ($Canonical -eq "dsh") {
    $patchPath = Join-Path $TargetHome ".dsh\profiles\desktop\cordis.patch.yml"
    $patchDir = Split-Path -Parent $patchPath
    if (-not (Test-Path $patchDir)) { New-Item -ItemType Directory -Force -Path $patchDir | Out-Null }
    $existingPatch = if (Test-Path $patchPath) { Get-Content -Raw $patchPath } else { "" }
    if (($existingPatch -notmatch "@hongmaple0820/dsh-memloom") -and ($existingPatch -notmatch "dsh-memloom-bridge")) {
      $entry = "- insert:`n    - id: memloom`n      name: '@hongmaple0820/dsh-memloom'`n"
      [System.IO.File]::WriteAllText($patchPath, ($existingPatch.TrimEnd() + "`n" + $entry).TrimStart("`r","`n"), [System.Text.UTF8Encoding]::new($false))
    }
    $applied += "DSH cordis.patch.yml"
  }

  if ($Canonical -eq "magpie") {
    $pluginsJsonPath = Join-Path $TargetHome ".config\magpie\plugins.json"
    $pluginsDir = Split-Path -Parent $pluginsJsonPath
    if (-not (Test-Path $pluginsDir)) { New-Item -ItemType Directory -Force -Path $pluginsDir | Out-Null }
    $bakJsonPath = "$pluginsJsonPath.memloom.bak"
    if ((Test-Path $pluginsJsonPath) -and (-not (Test-Path $bakJsonPath))) {
      Copy-Item -Force -Path $pluginsJsonPath -Destination $bakJsonPath
    }
    $rootObj = if (Test-Path $pluginsJsonPath) { (Get-Content -Raw $pluginsJsonPath | ConvertFrom-Json) } else { [pscustomobject]@{} }
    $existingList = @()
    if ($rootObj.PSObject.Properties["plugins"] -and $rootObj.plugins) {
      $existingList = @($rootObj.plugins | Where-Object {
        $s = if ($_.spec) { [string]$_.spec } else { "" }
        ($s -notmatch "memloom-plugin|memloom-page|magpie-memloom")
      })
    }
    $existingList += [pscustomobject]@{ spec = $InstallDir }
    $outObj = @{}
    foreach ($prop in $rootObj.PSObject.Properties) { $outObj[$prop.Name] = $prop.Value }
    $outObj["plugins"] = $existingList
    [System.IO.File]::WriteAllText($pluginsJsonPath, ($outObj | ConvertTo-Json -Depth 10) + "`n", [System.Text.UTF8Encoding]::new($false))
    $applied += "Magpie plugins.json"
  }

  if ($Canonical -eq "orca") {
    $orcaManifestPath = Join-Path $InstallDir "orca-plugin.json"
    $localMcpScript = Join-Path $InstallDir "bin\memloom-mcp.mjs"
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if ((Test-Path $orcaManifestPath) -and (Test-Path $localMcpScript) -and $nodeCmd) {
      $orcaObj = Get-Content -Raw $orcaManifestPath | ConvertFrom-Json
      if ($orcaObj.contributes) {
        $orcaObj.contributes.mcpServers = @([pscustomobject]@{ name = "memloom"; command = $nodeCmd.Source; args = @($localMcpScript) })
        [System.IO.File]::WriteAllText($orcaManifestPath, ($orcaObj | ConvertTo-Json -Depth 10) + "`n", [System.Text.UTF8Encoding]::new($false))
        $applied += "Orca orca-plugin.json MCP"
      }
    }
  }
  return ($applied -join ", ")
}

function Write-InstallSummary {
  param([object[]]$Records, [string]$ModeLabel, [string]$IntegrityLabel = "")
  Write-Host ""
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  Memloom Installation Summary" -ForegroundColor Green
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host ("  Mode       : {0}" -f $ModeLabel)
  Write-Host ("  Home Dir   : {0}" -f $HomeDir)
  Write-Host ("  Installed  : {0} platform(s)" -f $Records.Count)
  if ($IntegrityLabel) {
    Write-Host ("  Integrity  : {0}" -f $IntegrityLabel)
  }
  Write-Host ""
  $needsRestart = $false
  foreach ($rec in $Records) {
    $suffix = if ($rec.Restart) { " [restart host]" } else { "" }
    if ($rec.Restart) { $needsRestart = $true }
    Write-Host ("  + [{0,-11}] v{1} -> {2}{3}" -f $rec.Platform, $rec.Version, $rec.InstallDir, $suffix)
    if ($rec.Hooks) {
      Write-Host ("      host config: {0}" -f $rec.Hooks) -ForegroundColor DarkGray
    }
  }
  Write-Host ""
  Write-Host "  Next Steps:" -ForegroundColor Cyan
  if ($needsRestart) {
    Write-Host "    - Restart hosts marked [restart host] so the plugin activates."
  }
  Write-Host "    - Launch Web Studio     : npx -y @hongmaple0820/memloom studio"
  Write-Host "    - Interactive 13-Agent  : npx -y @hongmaple0820/memloom setup"
  Write-Host "    - Verify health         : npx -y @hongmaple0820/memloom doctor"
  Write-Host "    - Global CLI (optional) : npm install -g @hongmaple0820/memloom"
  Write-Host "    - Update / Uninstall    : npx -y @hongmaple0820/memloom update | npx -y @hongmaple0820/memloom uninstall"
  Write-Host "============================================================" -ForegroundColor Green
  Write-Host "  Author   : 鸿枫 (hongmaple) · https://scale-os.hongmaple.top/" -ForegroundColor DarkGray
  Write-Host "  Changelog: https://hongmaple0820.github.io/memloom/#changelog" -ForegroundColor DarkGray
  Write-Host "  Roadmap  : https://hongmaple0820.github.io/memloom/#roadmap" -ForegroundColor DarkGray
  Write-Host "  Issues   : https://github.com/hongmaple0820/memloom/issues" -ForegroundColor DarkGray
  Write-Host "  If Memloom helps you, a GitHub star goes a long way." -ForegroundColor DarkGray
  Write-Host "============================================================" -ForegroundColor Green
}

$targets = @()
if (-not $Platform -or -not $Platform.Trim()) {
  if ($ZipPath) {
    $targets = @(Infer-PlatformFromZip -FilePath $ZipPath)
  } elseif ($Interactive -or ((Test-IsInteractive) -and (-not $Yes))) {
    $targets = Select-PlatformsInteractive
  } else {
    $detected = Get-DetectedPlatforms
    $targets = if ($detected.Count -gt 0) { $detected } else { @("antigravity") }
  }
} else {
  $rawClean = $Platform.Trim().ToLowerInvariant()
  if ($rawClean -eq "all" -or $rawClean -eq "detected") {
    if ($ZipPath) {
      throw "Cannot combine -Platform $rawClean with -ZipPath. Use -OfflineDir <dir> for multi-platform offline installation."
    }
    $detected = Get-DetectedPlatforms
    $targets = if ($detected.Count -gt 0) { $detected } else { @("antigravity") }
  } else {
    foreach ($part in ($rawClean -split '[\s,]+')) {
      if (-not $part) { continue }
      if (-not $PlatformMap.ContainsKey($part)) {
        throw "Unsupported platform '$part'. Valid: antigravity, zcode, dsh, magpie, orca, claude-code, codex, opencode, codebuddy, workbuddy, all"
      }
      $specTmp = $PlatformMap[$part]
      $can = if ($specTmp.ContainsKey("Canonical")) { $specTmp.Canonical } else { $part }
      if ($targets -notcontains $can) { $targets += $can }
    }
  }
}

if ($ZipPath -and $targets.Count -gt 1) {
  throw "Cannot install multiple platforms from a single -ZipPath. Use -OfflineDir <dir> instead."
}

$tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("memloom-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null
$installedRecords = @()
$integrityModes = @()
$modeLabel = "GitHub Release"

try {
  if ($ZipPath -or $OfflineDir) {
    $modeLabel = if ($ZipPath) { "Offline Local ZIP" } else { "Offline Release Directory" }
    $sumsContent = @()
    if ($ZipPath) {
      $resolvedZip = (Resolve-Path -Path $ZipPath).Path
      if (-not (Test-Path $resolvedZip -PathType Leaf)) {
        throw "Offline ZIP not found: $ZipPath"
      }
      $siblingSums = Join-Path (Split-Path -Parent $resolvedZip) "SHA256SUMS.txt"
      if (Test-Path $siblingSums) { $sumsContent = Get-Content $siblingSums }
      $siblingManifest = Join-Path (Split-Path -Parent $resolvedZip) "manifest.json"
      $targetKey = $targets[0]
      $spec = $PlatformMap[$targetKey]
      $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
      $verClean = if ($resolvedZip -match '-v(\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?)\.zip$') { $Matches[1] } else { "offline" }

      $integrityMode = Verify-ArtifactIntegrity -FilePath $resolvedZip -ManifestPath $siblingManifest -SumsLines $sumsContent
      $integrityModes += $integrityMode
      $extractDir = Join-Path $tmpRoot ("extract-" + $canonical)
      Expand-Archive -Path $resolvedZip -DestinationPath $extractDir -Force
      Copy-InPlace -SrcDir $extractDir -DstDir $spec.InstallDir

      $marker = @{
        platform = $canonical
        version = $verClean
        installedAt = (Get-Date).ToUniversalTime().ToString("o")
        sourceBundle = $spec.SourceBundle
        installer = "github-offline-zip"
      } | ConvertTo-Json -Depth 3
      [System.IO.File]::WriteAllText((Join-Path $spec.InstallDir ".memloom-install.json"), $marker + "`n", [System.Text.UTF8Encoding]::new($false))
      $hooksNote = Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
      Write-Host "Installed Memloom offline ZIP ($verClean) for [$canonical] -> $($spec.InstallDir)"
      $installedRecords += [pscustomobject]@{ Platform = $canonical; Version = $verClean; InstallDir = $spec.InstallDir; Hooks = $hooksNote; Restart = $spec.Restart }
    } else {
      $resolvedDir = (Resolve-Path -Path $OfflineDir).Path
      if (-not (Test-Path $resolvedDir -PathType Container)) {
        throw "Offline directory not found: $OfflineDir"
      }
      $dirSums = Join-Path $resolvedDir "SHA256SUMS.txt"
      if (Test-Path $dirSums) { $sumsContent = Get-Content $dirSums }
      $dirManifest = Join-Path $resolvedDir "manifest.json"

      foreach ($targetKey in $targets) {
        $spec = $PlatformMap[$targetKey]
        $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
        $matched = Get-ChildItem -Path $resolvedDir -Filter "$($spec.Asset)*.zip" -File | Sort-Object Name -Descending | Select-Object -First 1
        if (-not $matched) {
          throw "No offline ZIP matching '$($spec.Asset)*.zip' found in $resolvedDir"
        }
        $verClean = if ($matched.Name -match '-v(\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?)\.zip$') { $Matches[1] } else { "offline" }

        $integrityMode = Verify-ArtifactIntegrity -FilePath $matched.FullName -ManifestPath $dirManifest -SumsLines $sumsContent
        $integrityModes += $integrityMode
        $extractDir = Join-Path $tmpRoot ("extract-" + $canonical)
        Expand-Archive -Path $matched.FullName -DestinationPath $extractDir -Force
        Copy-InPlace -SrcDir $extractDir -DstDir $spec.InstallDir

        $marker = @{
          platform = $canonical
          version = $verClean
          installedAt = (Get-Date).ToUniversalTime().ToString("o")
          sourceBundle = $spec.SourceBundle
          installer = "github-offline-zip"
        } | ConvertTo-Json -Depth 3
        [System.IO.File]::WriteAllText((Join-Path $spec.InstallDir ".memloom-install.json"), $marker + "`n", [System.Text.UTF8Encoding]::new($false))
        $hooksNote = Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
        Write-Host "Installed Memloom offline ZIP ($verClean) for [$canonical] -> $($spec.InstallDir)"
        $installedRecords += [pscustomobject]@{ Platform = $canonical; Version = $verClean; InstallDir = $spec.InstallDir; Hooks = $hooksNote; Restart = $spec.Restart }
      }
    }
  } else {
    $tag = $Version
    if ($tag -eq "latest") {
      try {
        $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "memloom-installer" }
        $tag = [string]$rel.tag_name
      } catch {
        throw "No published GitHub Release found for '$Repo'. Use -ZipPath <file.zip> or -OfflineDir <dir> for offline installation, or run: npx -y github:$Repo install-plugin all"
      }
    }
    if (-not $tag) {
      throw "Failed to resolve GitHub Release tag for '$Repo'. Use -ZipPath / -OfflineDir or npx -y github:$Repo install-plugin all"
    }
    if (-not $tag.StartsWith("v")) { $tag = "v$tag" }
    $verClean = $tag.TrimStart("v")
    $modeLabel = "Online GitHub Release ($tag)"

    $sumsUrl = "https://github.com/$Repo/releases/download/$tag/SHA256SUMS.txt"
    $sumsPath = Join-Path $tmpRoot "SHA256SUMS.txt"
    Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsPath -UseBasicParsing
    $sumsContent = Get-Content $sumsPath
    $manifestPath = Join-Path $tmpRoot "manifest.json"
    try {
      Invoke-WebRequest -Uri "https://github.com/$Repo/releases/download/$tag/manifest.json" -OutFile $manifestPath -UseBasicParsing
    } catch {
      $manifestPath = ""
      Write-Host ("Note: release {0} does not publish manifest.json; falling back to SHA256SUMS.txt only." -f $tag) -ForegroundColor Yellow
    }

    foreach ($targetKey in $targets) {
      $spec = $PlatformMap[$targetKey]
      $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
      $zipName = "$($spec.Asset)-$tag.zip"
      $zipPathTmp = Join-Path $tmpRoot $zipName
      $zipUrl = "https://github.com/$Repo/releases/download/$tag/$zipName"

      Write-Host "Downloading $zipName ($tag)..."
      Invoke-WebRequest -Uri $zipUrl -OutFile $zipPathTmp -UseBasicParsing
      $integrityMode = Verify-ArtifactIntegrity -FilePath $zipPathTmp -ManifestPath $manifestPath -SumsLines $sumsContent
      $integrityModes += $integrityMode

      $extractDir = Join-Path $tmpRoot ("extract-" + $canonical)
      Expand-Archive -Path $zipPathTmp -DestinationPath $extractDir -Force
      Copy-InPlace -SrcDir $extractDir -DstDir $spec.InstallDir

      $marker = @{
        platform = $canonical
        version = $verClean
        installedAt = (Get-Date).ToUniversalTime().ToString("o")
        sourceBundle = $spec.SourceBundle
        installer = "github-release"
      } | ConvertTo-Json -Depth 3
      [System.IO.File]::WriteAllText((Join-Path $spec.InstallDir ".memloom-install.json"), $marker + "`n", [System.Text.UTF8Encoding]::new($false))
      $hooksNote = Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
      Write-Host "Installed Memloom $tag plugin for [$canonical] -> $($spec.InstallDir)"
      $installedRecords += [pscustomobject]@{ Platform = $canonical; Version = $verClean; InstallDir = $spec.InstallDir; Hooks = $hooksNote; Restart = $spec.Restart }
    }
  }

  $integrityLabel = Get-IntegrityLabel
  Write-InstallSummary -Records $installedRecords -ModeLabel $modeLabel -IntegrityLabel $integrityLabel
} finally {
  Remove-Item -Recurse -Force -Path $tmpRoot -ErrorAction SilentlyContinue
}
