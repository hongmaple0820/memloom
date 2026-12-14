param(
  [string]$Platform = "antigravity",
  [string]$Version = "latest",
  [string]$Repo = "hongmaple0820/memloom",
  [string]$ZipPath = "",
  [string]$OfflineDir = "",
  [string]$HomeDir = $HOME
)

$ErrorActionPreference = "Stop"

$PlatformMap = @{
  "antigravity" = @{ Asset = "memloom-antigravity"; InstallDir = (Join-Path $HomeDir ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".gemini"); SourceBundle = "plugin-bundle" }
  "agy"         = @{ Asset = "memloom-antigravity"; InstallDir = (Join-Path $HomeDir ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".gemini"); SourceBundle = "plugin-bundle"; Canonical = "antigravity" }
  "zcode"       = @{ Asset = "memloom-zcode";       InstallDir = (Join-Path $HomeDir ".zcode\plugins\memloom");         AgentDir = (Join-Path $HomeDir ".zcode");  SourceBundle = "zcode-plugin" }
  "dsh"         = @{ Asset = "memloom-dsh";         InstallDir = (Join-Path $HomeDir ".dsh\plugins\dsh-memloom-bridge"); AgentDir = (Join-Path $HomeDir ".dsh"); SourceBundle = "dsh-plugin" }
  "claude-code" = @{ Asset = "memloom-claude-code"; InstallDir = (Join-Path $HomeDir ".claude\plugins\memloom");        AgentDir = (Join-Path $HomeDir ".claude"); SourceBundle = "claude-plugin" }
  "claude"      = @{ Asset = "memloom-claude-code"; InstallDir = (Join-Path $HomeDir ".claude\plugins\memloom");        AgentDir = (Join-Path $HomeDir ".claude"); SourceBundle = "claude-plugin"; Canonical = "claude-code" }
  "codex"       = @{ Asset = "memloom-codex";       InstallDir = (Join-Path $HomeDir ".codex\plugins\memloom");         AgentDir = (Join-Path $HomeDir ".codex");  SourceBundle = "codex-plugin" }
  "codebuddy"   = @{ Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HomeDir ".codebuddy\plugins\memloom");     AgentDir = (Join-Path $HomeDir ".codebuddy"); SourceBundle = "codebuddy-plugin" }
  "workbuddy"   = @{ Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HomeDir ".workbuddy\plugins\memloom");     AgentDir = (Join-Path $HomeDir ".workbuddy"); SourceBundle = "codebuddy-plugin" }
  "opencode"    = @{ Asset = "memloom-opencode";    InstallDir = (Join-Path $HomeDir ".config\opencode\plugins\memloom"); AgentDir = (Join-Path $HomeDir ".config\opencode"); SourceBundle = "opencode-plugin" }
  "magpie"      = @{ Asset = "memloom-magpie";      InstallDir = (Join-Path $HomeDir ".config\magpie\memloom-plugin"); AgentDir = (Join-Path $HomeDir ".config\magpie"); SourceBundle = "magpie-plugin" }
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

function Verify-ZipSha256 {
  param([string]$FilePath, [string[]]$SumsLines)
  if (-not $SumsLines -or $SumsLines.Count -eq 0) { return }
  $leaf = Split-Path -Leaf $FilePath
  $expectedLine = $SumsLines | Where-Object { $_ -match "\s$([regex]::Escape($leaf))$" } | Select-Object -First 1
  if ($expectedLine) {
    $expectedHash = ($expectedLine -split '\s+')[0].ToLowerInvariant()
    $actualHash = (Get-FileHash -Algorithm SHA256 -Path $FilePath).Hash.ToLowerInvariant()
    if ($expectedHash -ne $actualHash) {
      throw "SHA-256 mismatch for $leaf (expected $expectedHash, got $actualHash)"
    }
  }
}

function Apply-HostHooks {
  param([string]$Canonical, [string]$InstallDir, [string]$TargetHome)
  if ($Canonical -eq "dsh") {
    $patchPath = Join-Path $TargetHome ".dsh\profiles\desktop\cordis.patch.yml"
    $patchDir = Split-Path -Parent $patchPath
    if (-not (Test-Path $patchDir)) { New-Item -ItemType Directory -Force -Path $patchDir | Out-Null }
    $existingPatch = if (Test-Path $patchPath) { Get-Content -Raw $patchPath } else { "" }
    if (($existingPatch -notmatch "@hongmaple0820/dsh-memloom") -and ($existingPatch -notmatch "dsh-memloom-bridge")) {
      $entry = "- insert:`n    - id: memloom`n      name: '@hongmaple0820/dsh-memloom'`n"
      [System.IO.File]::WriteAllText($patchPath, ($existingPatch.TrimEnd() + "`n" + $entry).TrimStart("`r","`n"), [System.Text.UTF8Encoding]::new($false))
    }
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
  }
}

$targets = @()
if ($Platform -eq "all") {
  if ($ZipPath) {
    throw "Cannot combine -Platform all with -ZipPath. Use -OfflineDir <dir> for multi-platform offline installation."
  }
  foreach ($k in @("antigravity","zcode","dsh","claude-code","codex","codebuddy","workbuddy","opencode","magpie")) {
    if (Test-Path $PlatformMap[$k].AgentDir) { $targets += $k }
  }
  if ($targets.Count -eq 0) { $targets = @("antigravity") }
} else {
  $key = $Platform.ToLowerInvariant()
  if (-not $PlatformMap.ContainsKey($key)) {
    throw "Unsupported platform '$Platform'. Valid: antigravity, zcode, dsh, claude-code, codex, codebuddy, workbuddy, opencode, magpie, all"
  }
  $targets = @($key)
}

$tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("memloom-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null

try {
  if ($ZipPath -or $OfflineDir) {
    $sumsContent = @()
    if ($ZipPath) {
      $resolvedZip = (Resolve-Path -Path $ZipPath).Path
      if (-not (Test-Path $resolvedZip -PathType Leaf)) {
        throw "Offline ZIP not found: $ZipPath"
      }
      $siblingSums = Join-Path (Split-Path -Parent $resolvedZip) "SHA256SUMS.txt"
      if (Test-Path $siblingSums) { $sumsContent = Get-Content $siblingSums }
      $targetKey = $targets[0]
      $spec = $PlatformMap[$targetKey]
      $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
      $verClean = if ($resolvedZip -match '-v(\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?)\.zip$') { $Matches[1] } else { "offline" }

      Verify-ZipSha256 -FilePath $resolvedZip -SumsLines $sumsContent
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
      Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
      Write-Host "Installed Memloom offline ZIP ($verClean) for [$canonical] -> $($spec.InstallDir)"
    } else {
      $resolvedDir = (Resolve-Path -Path $OfflineDir).Path
      if (-not (Test-Path $resolvedDir -PathType Container)) {
        throw "Offline directory not found: $OfflineDir"
      }
      $dirSums = Join-Path $resolvedDir "SHA256SUMS.txt"
      if (Test-Path $dirSums) { $sumsContent = Get-Content $dirSums }

      foreach ($targetKey in $targets) {
        $spec = $PlatformMap[$targetKey]
        $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
        $matched = Get-ChildItem -Path $resolvedDir -Filter "$($spec.Asset)*.zip" -File | Sort-Object Name -Descending | Select-Object -First 1
        if (-not $matched) {
          throw "No offline ZIP matching '$($spec.Asset)*.zip' found in $resolvedDir"
        }
        $verClean = if ($matched.Name -match '-v(\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.]+)?)\.zip$') { $Matches[1] } else { "offline" }

        Verify-ZipSha256 -FilePath $matched.FullName -SumsLines $sumsContent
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
        Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
        Write-Host "Installed Memloom offline ZIP ($verClean) for [$canonical] -> $($spec.InstallDir)"
      }
    }
  } else {
    $tag = $Version
    if ($tag -eq "latest") {
      try {
        $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "memloom-installer" }
        $tag = [string]$rel.tag_name
      } catch {
        throw "No published GitHub Release found for '$Repo'. Use -ZipPath <file.zip> or -OfflineDir <dir> for offline installation, or run: npx -y github:$Repo install-plugin $Platform"
      }
    }
    if (-not $tag) {
      throw "Failed to resolve GitHub Release tag for '$Repo'. Use -ZipPath / -OfflineDir or npx -y github:$Repo install-plugin $Platform"
    }
    if (-not $tag.StartsWith("v")) { $tag = "v$tag" }
    $verClean = $tag.TrimStart("v")

    $sumsUrl = "https://github.com/$Repo/releases/download/$tag/SHA256SUMS.txt"
    $sumsPath = Join-Path $tmpRoot "SHA256SUMS.txt"
    Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsPath -UseBasicParsing
    $sumsContent = Get-Content $sumsPath

    foreach ($targetKey in $targets) {
      $spec = $PlatformMap[$targetKey]
      $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
      $zipName = "$($spec.Asset)-$tag.zip"
      $zipPathTmp = Join-Path $tmpRoot $zipName
      $zipUrl = "https://github.com/$Repo/releases/download/$tag/$zipName"

      Write-Host "Downloading $zipName ($tag)..."
      Invoke-WebRequest -Uri $zipUrl -OutFile $zipPathTmp -UseBasicParsing
      Verify-ZipSha256 -FilePath $zipPathTmp -SumsLines $sumsContent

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
      Apply-HostHooks -Canonical $canonical -InstallDir $spec.InstallDir -TargetHome $HomeDir
      Write-Host "Installed Memloom $tag plugin for [$canonical] -> $($spec.InstallDir)"
    }
  }
} finally {
  Remove-Item -Recurse -Force -Path $tmpRoot -ErrorAction SilentlyContinue
}
