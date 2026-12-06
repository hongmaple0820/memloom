param(
  [string]$Platform = "antigravity",
  [string]$Version = "latest",
  [string]$Repo = "hongmaple0820/memloom"
)

$ErrorActionPreference = "Stop"

$PlatformMap = @{
  "antigravity" = @{ Asset = "memloom-antigravity"; InstallDir = (Join-Path $HOME ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HOME ".gemini"); SourceBundle = "plugin-bundle" }
  "agy"         = @{ Asset = "memloom-antigravity"; InstallDir = (Join-Path $HOME ".gemini\config\plugins\memloom"); AgentDir = (Join-Path $HOME ".gemini"); SourceBundle = "plugin-bundle"; Canonical = "antigravity" }
  "zcode"       = @{ Asset = "memloom-zcode";       InstallDir = (Join-Path $HOME ".zcode\plugins\memloom");         AgentDir = (Join-Path $HOME ".zcode");  SourceBundle = "zcode-plugin" }
  "dsh"         = @{ Asset = "memloom-dsh";         InstallDir = (Join-Path $HOME ".dsh\plugins\dsh-memloom-bridge"); AgentDir = (Join-Path $HOME ".dsh"); SourceBundle = "dsh-plugin" }
  "claude-code" = @{ Asset = "memloom-claude-code"; InstallDir = (Join-Path $HOME ".claude\plugins\memloom");        AgentDir = (Join-Path $HOME ".claude"); SourceBundle = "claude-plugin" }
  "claude"      = @{ Asset = "memloom-claude-code"; InstallDir = (Join-Path $HOME ".claude\plugins\memloom");        AgentDir = (Join-Path $HOME ".claude"); SourceBundle = "claude-plugin"; Canonical = "claude-code" }
  "codex"       = @{ Asset = "memloom-codex";       InstallDir = (Join-Path $HOME ".codex\plugins\memloom");         AgentDir = (Join-Path $HOME ".codex");  SourceBundle = "codex-plugin" }
  "codebuddy"   = @{ Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HOME ".codebuddy\plugins\memloom");     AgentDir = (Join-Path $HOME ".codebuddy"); SourceBundle = "codebuddy-plugin" }
  "workbuddy"   = @{ Asset = "memloom-codebuddy";   InstallDir = (Join-Path $HOME ".workbuddy\plugins\memloom");     AgentDir = (Join-Path $HOME ".workbuddy"); SourceBundle = "codebuddy-plugin" }
  "opencode"    = @{ Asset = "memloom-opencode";    InstallDir = (Join-Path $HOME ".config\opencode\plugins\memloom"); AgentDir = (Join-Path $HOME ".config\opencode"); SourceBundle = "opencode-plugin" }
  "magpie"      = @{ Asset = "memloom-magpie";      InstallDir = (Join-Path $HOME ".config\magpie\memloom-plugin"); AgentDir = (Join-Path $HOME ".config\magpie"); SourceBundle = "magpie-plugin" }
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

$tag = $Version
if ($tag -eq "latest") {
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ "User-Agent" = "memloom-installer" }
  $tag = [string]$rel.tag_name
}
if (-not $tag.StartsWith("v")) { $tag = "v$tag" }
$verClean = $tag.TrimStart("v")

$targets = @()
if ($Platform -eq "all") {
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
  $sumsUrl = "https://github.com/$Repo/releases/download/$tag/SHA256SUMS.txt"
  $sumsPath = Join-Path $tmpRoot "SHA256SUMS.txt"
  Invoke-WebRequest -Uri $sumsUrl -OutFile $sumsPath -UseBasicParsing
  $sumsContent = Get-Content $sumsPath

  foreach ($targetKey in $targets) {
    $spec = $PlatformMap[$targetKey]
    $canonical = if ($spec.ContainsKey("Canonical")) { $spec.Canonical } else { $targetKey }
    $zipName = "$($spec.Asset)-$tag.zip"
    $zipPath = Join-Path $tmpRoot $zipName
    $zipUrl = "https://github.com/$Repo/releases/download/$tag/$zipName"

    Write-Host "Downloading $zipName ($tag)..."
    Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing

    $expectedLine = $sumsContent | Where-Object { $_ -match "\s$([regex]::Escape($zipName))$" } | Select-Object -First 1
    if ($expectedLine) {
      $expectedHash = ($expectedLine -split '\s+')[0].ToLowerInvariant()
      $actualHash = (Get-FileHash -Algorithm SHA256 -Path $zipPath).Hash.ToLowerInvariant()
      if ($expectedHash -ne $actualHash) {
        throw "SHA-256 mismatch for $zipName (expected $expectedHash, got $actualHash)"
      }
    }

    $extractDir = Join-Path $tmpRoot ("extract-" + $canonical)
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    Copy-InPlace -SrcDir $extractDir -DstDir $spec.InstallDir

    $marker = @{
      platform = $canonical
      version = $verClean
      installedAt = (Get-Date).ToUniversalTime().ToString("o")
      sourceBundle = $spec.SourceBundle
      installer = "github-release"
    } | ConvertTo-Json -Depth 3
    [System.IO.File]::WriteAllText((Join-Path $spec.InstallDir ".memloom-install.json"), $marker + "`n", [System.Text.UTF8Encoding]::new($false))

    if ($canonical -eq "dsh") {
      $patchPath = Join-Path $HOME ".dsh\profiles\desktop\cordis.patch.yml"
      $patchDir = Split-Path -Parent $patchPath
      if (-not (Test-Path $patchDir)) { New-Item -ItemType Directory -Force -Path $patchDir | Out-Null }
      $existingPatch = if (Test-Path $patchPath) { Get-Content -Raw $patchPath } else { "" }
      if ($existingPatch -notmatch "dsh-memloom-bridge") {
        $entry = "- insert:`n    - id: memloom-bridge`n      name: dsh-memloom-bridge`n"
        [System.IO.File]::WriteAllText($patchPath, ($existingPatch.TrimEnd() + "`n" + $entry).TrimStart("`r","`n"), [System.Text.UTF8Encoding]::new($false))
      }
    }

    if ($canonical -eq "magpie") {
      $pluginsJsonPath = Join-Path $HOME ".config\magpie\plugins.json"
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
      $existingList += [pscustomobject]@{ spec = $spec.InstallDir }
      $outObj = @{}
      foreach ($prop in $rootObj.PSObject.Properties) { $outObj[$prop.Name] = $prop.Value }
      $outObj["plugins"] = $existingList
      [System.IO.File]::WriteAllText($pluginsJsonPath, ($outObj | ConvertTo-Json -Depth 10) + "`n", [System.Text.UTF8Encoding]::new($false))
    }

    Write-Host "Installed Memloom $tag plugin for [$canonical] -> $($spec.InstallDir)"
  }
} finally {
  Remove-Item -Recurse -Force -Path $tmpRoot -ErrorAction SilentlyContinue
}
