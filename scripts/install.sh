#!/usr/bin/env bash
set -euo pipefail

PLATFORM=""
VERSION="latest"
REPO="hongmaple0820/memloom"
ZIP_PATH=""
OFFLINE_DIR=""
HOME_DIR="${HOME}"
YES_MODE=0
FORCE_INTERACTIVE=0

ALL_PLATFORMS=(antigravity zcode dsh magpie orca claude-code codex opencode codebuddy workbuddy)

print_usage() {
  cat <<'EOF'
Memloom Multi-Platform Plugin Installer (Bash)

Usage:
  install.sh [platform|all|p1,p2] [options]

Options:
  --yes, -y               Silent mode (auto-detect installed agents without prompts)
  --interactive, -i       Force interactive numbered platform selection menu
  --version <tag>         Release version tag (default: latest)
  --repo <owner/repo>     GitHub repository (default: hongmaple0820/memloom)
  --zip <file.zip>        Install single platform from local offline ZIP
  --offline-dir <dir>     Install platform(s) from local offline ZIP directory
  --home-dir <dir>        Override target HOME directory (default: $HOME)
  --help, -h              Show this help message
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y)
      YES_MODE=1
      shift
      ;;
    --interactive|-i)
      FORCE_INTERACTIVE=1
      shift
      ;;
    --version)
      VERSION="${2:-latest}"
      shift 2
      ;;
    --repo)
      REPO="${2:-hongmaple0820/memloom}"
      shift 2
      ;;
    --zip)
      ZIP_PATH="${2:-}"
      shift 2
      ;;
    --offline-dir)
      OFFLINE_DIR="${2:-}"
      shift 2
      ;;
    --home-dir)
      HOME_DIR="${2:-${HOME}}"
      shift 2
      ;;
    --help|-h)
      print_usage
      exit 0
      ;;
    -*)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
    *)
      if [ -z "$PLATFORM" ]; then
        PLATFORM="$1"
      fi
      shift
      ;;
  esac
done

resolve_spec() {
  local raw
  raw="$(printf "%s" "$1" | tr '[:upper:]' '[:lower:]')"
  case "$raw" in
    antigravity|agy)
      echo "antigravity|Google Antigravity|memloom-antigravity|${HOME_DIR}/.gemini/config/plugins/memloom|${HOME_DIR}/.gemini|plugin-bundle|Inline MCP Apps|0" ;;
    zcode)
      echo "zcode|ZCode (Z.ai)|memloom-zcode|${HOME_DIR}/.zcode/plugins/memloom|${HOME_DIR}/.zcode|zcode-plugin|Native Plugin UI|1" ;;
    dsh|deepseek-harness)
      echo "dsh|DeepSeek Harness|memloom-dsh|${HOME_DIR}/.dsh/plugins/dsh-memloom-bridge|${HOME_DIR}/.dsh|dsh-plugin|Cordis Sidebar|1" ;;
    magpie)
      echo "magpie|Magpie|memloom-magpie|${HOME_DIR}/.config/magpie/memloom-plugin|${HOME_DIR}/.config/magpie|magpie-plugin|Native Page|0" ;;
    orca)
      echo "orca|Orca (Agent IDE)|memloom-orca|${HOME_DIR}/.orca/plugins/memloom|${HOME_DIR}/.orca|orca-plugin|Orca Panel|1" ;;
    claude-code|claude)
      echo "claude-code|Claude Code|memloom-claude-code|${HOME_DIR}/.claude/plugins/memloom|${HOME_DIR}/.claude|claude-plugin|Browser Studio|0" ;;
    codex)
      echo "codex|OpenAI Codex|memloom-codex|${HOME_DIR}/.codex/plugins/memloom|${HOME_DIR}/.codex|codex-plugin|Browser Studio|1" ;;
    opencode)
      echo "opencode|OpenCode|memloom-opencode|${HOME_DIR}/.config/opencode/plugins/memloom|${HOME_DIR}/.config/opencode|opencode-plugin|Browser Studio|1" ;;
    codebuddy)
      echo "codebuddy|CodeBuddy|memloom-codebuddy|${HOME_DIR}/.codebuddy/plugins/memloom|${HOME_DIR}/.codebuddy|codebuddy-plugin|Browser Studio|1" ;;
    workbuddy)
      echo "workbuddy|WorkBuddy|memloom-codebuddy|${HOME_DIR}/.workbuddy/plugins/memloom|${HOME_DIR}/.workbuddy|codebuddy-plugin|Browser Studio|1" ;;
    *)
      echo "Unsupported platform: $1" >&2
      exit 1 ;;
  esac
}

detect_installed_platforms() {
  DETECTED=()
  for cand in "${ALL_PLATFORMS[@]}"; do
    IFS='|' read -r _id _name _asset _dir agent_dir _bundle _ui _restart <<< "$(resolve_spec "$cand")"
    if [ -d "$agent_dir" ]; then
      DETECTED+=("$cand")
    fi
  done
}

infer_platform_from_zip() {
  local base
  base="$(basename "$1" | tr '[:upper:]' '[:lower:]')"
  for cand in "${ALL_PLATFORMS[@]}"; do
    IFS='|' read -r id _name asset _dir _agent _bundle _ui _restart <<< "$(resolve_spec "$cand")"
    case "$base" in
      "${asset}"*) printf "%s" "$id"; return 0 ;;
    esac
  done
  printf "antigravity"
}

add_target_unique() {
  local item="$1"
  local existing
  for existing in "${TARGETS[@]:-}"; do
    if [ "$existing" = "$item" ]; then
      return 0
    fi
  done
  TARGETS+=("$item")
}

select_platforms_interactive() {
  detect_installed_platforms
  local defaults=()
  if [ "${#DETECTED[@]}" -gt 0 ]; then
    defaults=("${DETECTED[@]}")
  else
    defaults=("antigravity")
  fi

  echo ""
  echo "============================================================"
  echo "  Memloom Interactive Plugin Installer (Bash)"
  echo "  Local-first tiered cognitive & procedural memory OS"
  echo "  Author  : 鸿枫 (hongmaple) · https://scale-os.hongmaple.top/"
  echo "  Site    : https://hongmaple0820.github.io/memloom/"
  echo "  License : Memloom Community License v2.0 (artifacts free)"
  echo "============================================================"
  echo "  Home directory : ${HOME_DIR}"
  echo "  Detected hosts : ${#DETECTED[@]} / ${#ALL_PLATFORMS[@]}"
  echo "  Tip: '*' marks the default selection; press Enter to install it."
  echo ""

  local idx=1
  for cand in "${ALL_PLATFORMS[@]}"; do
    IFS='|' read -r id name _asset _dir agent_dir _bundle ui _restart <<< "$(resolve_spec "$cand")"
    local status="[not found]"
    local mark=" "
    if [ -d "$agent_dir" ]; then
      status="[detected]"
    fi
    for d in "${defaults[@]}"; do
      if [ "$d" = "$id" ]; then
        mark="*"
        break
      fi
    done
    printf "  %s [%d] %-20s (%-11s) %-11s %s\n" "$mark" "$idx" "$name" "$id" "$status" "$ui"
    idx=$((idx + 1))
  done

  echo ""
  local def_joined
  def_joined="$(IFS=', '; printf "%s" "${defaults[*]}")"
  echo "  Enter numbers (e.g. 1,5 or 1-3), 'a'=all, 'd'=detected, 'q'=cancel,"
  printf "  or press Enter to install [%s]: " "$def_joined"
  local answer=""
  if ! read -r answer; then
    answer=""
  fi
  answer="$(printf "%s" "$answer" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"

  if [ -z "$answer" ] || [ "$answer" = "d" ] || [ "$answer" = "detected" ]; then
    TARGETS=("${defaults[@]}")
    return 0
  fi
  if [ "$answer" = "q" ] || [ "$answer" = "quit" ] || [ "$answer" = "cancel" ]; then
    echo "Installation cancelled."
    exit 0
  fi
  if [ "$answer" = "a" ] || [ "$answer" = "all" ]; then
    TARGETS=("${ALL_PLATFORMS[@]}")
    return 0
  fi

  TARGETS=()
  local cleaned
  cleaned="$(printf "%s" "$answer" | tr ',' ' ')"
  local tok
  for tok in $cleaned; do
    if [[ "$tok" =~ ^([0-9]+)-([0-9]+)$ ]]; then
      local s="${BASH_REMATCH[1]}"
      local e="${BASH_REMATCH[2]}"
      if [ "$s" -gt "$e" ]; then
        local tmp="$s"; s="$e"; e="$tmp"
      fi
      local n
      for ((n = s; n <= e; n++)); do
        if [ "$n" -ge 1 ] && [ "$n" -le "${#ALL_PLATFORMS[@]}" ]; then
          add_target_unique "${ALL_PLATFORMS[$((n - 1))]}"
        fi
      done
    elif [[ "$tok" =~ ^[0-9]+$ ]]; then
      if [ "$tok" -ge 1 ] && [ "$tok" -le "${#ALL_PLATFORMS[@]}" ]; then
        add_target_unique "${ALL_PLATFORMS[$((tok - 1))]}"
      fi
    else
      if spec_line="$(resolve_spec "$tok" 2>/dev/null)"; then
        IFS='|' read -r can _rest <<< "$spec_line"
        add_target_unique "$can"
      fi
    fi
  done

  if [ "${#TARGETS[@]}" -eq 0 ]; then
    echo "No valid selection recognized; falling back to [${def_joined}]."
    TARGETS=("${defaults[@]}")
  fi
}

resolve_tag() {
  if [ "$VERSION" = "latest" ]; then
    local body
    if ! body="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null)"; then
      echo "No published GitHub Release found for '${REPO}'. Use --zip <file.zip> or --offline-dir <dir> for offline installation, or run: npx -y github:${REPO} install-plugin all" >&2
      exit 1
    fi
    printf "%s" "$body" | node -e '
      let s = "";
      process.stdin.on("data", c => s += c);
      process.stdin.on("end", () => {
        try {
          const j = JSON.parse(s);
          if (!j.tag_name) process.exit(1);
          process.stdout.write(String(j.tag_name));
        } catch {
          process.exit(1);
        }
      });
    ' || {
      echo "Failed to resolve GitHub Release tag for '${REPO}'. Use --zip / --offline-dir or npx -y github:${REPO} install-plugin all" >&2
      exit 1
    }
  else
    case "$VERSION" in
      v*) printf "%s" "$VERSION" ;;
      *) printf "v%s" "$VERSION" ;;
    esac
  fi
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  else
    node -e '
      const fs = require("node:fs");
      const crypto = require("node:crypto");
      process.stdout.write(crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex"));
    ' "$1"
  fi
}

verify_zip_sha256() {
  local zip_file="$1"
  local sums_file="$2"
  if [ ! -f "$sums_file" ]; then
    return 0
  fi
  local base_name
  base_name="$(basename "$zip_file")"
  local expected_hash
  expected_hash="$(awk -v f="$base_name" '$2 == f {print tolower($1); exit}' "$sums_file")"
  if [ -n "$expected_hash" ]; then
    local actual_hash
    actual_hash="$(sha256_file "$zip_file")"
    if [ "$expected_hash" != "$actual_hash" ]; then
      echo "SHA-256 mismatch for ${base_name}: expected ${expected_hash}, got ${actual_hash}" >&2
      exit 1
    fi
  fi
}

extract_zip() {
  local zip_path="$1"
  local dest_dir="$2"
  mkdir -p "$dest_dir"
  if command -v unzip >/dev/null 2>&1; then
    unzip -oq "$zip_path" -d "$dest_dir"
  else
    python3 -m zipfile -e "$zip_path" "$dest_dir"
  fi
}

apply_host_hooks() {
  local canonical="$1"
  local install_dir="$2"
  LAST_HOOK_NOTE=""

  if [ "$canonical" = "dsh" ]; then
    local patch_dir="${HOME_DIR}/.dsh/profiles/desktop"
    local patch_file="${patch_dir}/cordis.patch.yml"
    mkdir -p "$patch_dir"
    if [ ! -f "$patch_file" ] || ! grep -Eq "@hongmaple0820/dsh-memloom|dsh-memloom-bridge" "$patch_file"; then
      printf "\n- insert:\n    - id: memloom\n      name: '@hongmaple0820/dsh-memloom'\n" >> "$patch_file"
    fi
    LAST_HOOK_NOTE="DSH cordis.patch.yml"
  fi

  if [ "$canonical" = "magpie" ]; then
    local plugins_json="${HOME_DIR}/.config/magpie/plugins.json"
    mkdir -p "$(dirname "$plugins_json")"
    node -e '
      const fs = require("node:fs");
      const p = process.argv[1];
      const dir = process.argv[2];
      if (fs.existsSync(p) && !fs.existsSync(p + ".memloom.bak")) {
        fs.copyFileSync(p, p + ".memloom.bak");
      }
      let root = {};
      try { if (fs.existsSync(p)) root = JSON.parse(fs.readFileSync(p, "utf8")); } catch {}
      const list = Array.isArray(root.plugins) ? root.plugins : [];
      const kept = list.filter((e) => !e || typeof e.spec !== "string" || !/memloom-plugin|memloom-page|magpie-memloom/i.test(e.spec));
      kept.push({ spec: dir });
      fs.writeFileSync(p, JSON.stringify({ ...root, plugins: kept }, null, 2) + "\n", "utf8");
    ' "$plugins_json" "$install_dir"
    LAST_HOOK_NOTE="Magpie plugins.json"
  fi

  if [ "$canonical" = "orca" ]; then
    local orca_manifest="${install_dir}/orca-plugin.json"
    local local_mcp="${install_dir}/bin/memloom-mcp.mjs"
    if [ -f "$orca_manifest" ] && [ -f "$local_mcp" ] && command -v node >/dev/null 2>&1; then
      node -e '
        const fs = require("node:fs");
        const p = process.argv[1];
        const mcp = process.argv[2];
        const root = JSON.parse(fs.readFileSync(p, "utf8"));
        if (root && root.contributes) {
          root.contributes.mcpServers = [{ name: "memloom", command: process.execPath, args: [mcp] }];
          fs.writeFileSync(p, JSON.stringify(root, null, 2) + "\n", "utf8");
        }
      ' "$orca_manifest" "$local_mcp"
      LAST_HOOK_NOTE="Orca orca-plugin.json MCP"
    fi
  fi
}

extract_version_from_zip_name() {
  local zip_name="$1"
  if [[ "$zip_name" =~ -v([0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.]+)?)\.zip$ ]]; then
    printf "%s" "${BASH_REMATCH[1]}"
  else
    printf "offline"
  fi
}

print_summary() {
  local mode_label="$1"
  echo ""
  echo "============================================================"
  echo "  Memloom Installation Summary"
  echo "============================================================"
  echo "  Mode       : ${mode_label}"
  echo "  Home Dir   : ${HOME_DIR}"
  echo "  Installed  : ${#SUMMARY_ROWS[@]} platform(s)"
  echo ""
  local needs_restart=0
  local row
  for row in "${SUMMARY_ROWS[@]}"; do
    IFS='|' read -r r_plat r_ver r_dir r_hooks r_restart <<< "$row"
    local suffix=""
    if [ "$r_restart" = "1" ]; then
      suffix=" [restart host]"
      needs_restart=1
    fi
    printf "  + [%-11s] v%s -> %s%s\n" "$r_plat" "$r_ver" "$r_dir" "$suffix"
    if [ -n "$r_hooks" ]; then
      printf "      host config: %s\n" "$r_hooks"
    fi
  done
  echo ""
  echo "  Next Steps:"
  if [ "$needs_restart" = "1" ]; then
    echo "    - Restart hosts marked [restart host] so the plugin activates."
  fi
  echo "    - Launch Web Studio     : npx -y @hongmaple0820/memloom studio"
  echo "    - Interactive 13-Agent  : npx -y @hongmaple0820/memloom setup"
  echo "    - Verify health         : npx -y @hongmaple0820/memloom doctor"
  echo "    - Global CLI (optional) : npm install -g @hongmaple0820/memloom"
  echo "    - Update / Uninstall    : npx -y @hongmaple0820/memloom update | npx -y @hongmaple0820/memloom uninstall"
  echo "============================================================"
  echo "  Author  : 鸿枫 (hongmaple) · https://scale-os.hongmaple.top/"
  echo "  Changelog: https://hongmaple0820.github.io/memloom/#changelog"
  echo "  Roadmap  : https://hongmaple0820.github.io/memloom/#roadmap"
  echo "  Issues   : https://github.com/hongmaple0820/memloom/issues"
  echo "  If Memloom helps you, a GitHub star goes a long way."
  echo "============================================================"
}

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

TARGETS=()
if [ -z "$PLATFORM" ]; then
  if [ -n "$ZIP_PATH" ]; then
    TARGETS=("$(infer_platform_from_zip "$ZIP_PATH")")
  elif [ "$FORCE_INTERACTIVE" = "1" ] || { [ "$YES_MODE" = "0" ] && [ -t 0 ] && [ -t 1 ]; }; then
    select_platforms_interactive
  else
    detect_installed_platforms
    if [ "${#DETECTED[@]}" -gt 0 ]; then
      TARGETS=("${DETECTED[@]}")
    else
      TARGETS=("antigravity")
    fi
  fi
else
  PLAT_LOWER="$(printf "%s" "$PLATFORM" | tr '[:upper:]' '[:lower:]')"
  if [ "$PLAT_LOWER" = "all" ] || [ "$PLAT_LOWER" = "detected" ]; then
    if [ -n "$ZIP_PATH" ]; then
      echo "Cannot combine '${PLAT_LOWER}' with --zip. Use --offline-dir <dir> for multi-platform offline installation." >&2
      exit 1
    fi
    detect_installed_platforms
    if [ "${#DETECTED[@]}" -gt 0 ]; then
      TARGETS=("${DETECTED[@]}")
    else
      TARGETS=("antigravity")
    fi
  else
    for part in $(printf "%s" "$PLAT_LOWER" | tr ',' ' '); do
      IFS='|' read -r can _rest <<< "$(resolve_spec "$part")"
      add_target_unique "$can"
    done
  fi
fi

if [ -n "$ZIP_PATH" ] && [ "${#TARGETS[@]}" -gt 1 ]; then
  echo "Cannot install multiple platforms from a single --zip. Use --offline-dir <dir> instead." >&2
  exit 1
fi

SUMMARY_ROWS=()
LAST_HOOK_NOTE=""
MODE_LABEL="GitHub Release"

if [ -n "$ZIP_PATH" ]; then
  MODE_LABEL="Offline Local ZIP"
  if [ ! -f "$ZIP_PATH" ]; then
    echo "Offline ZIP not found: ${ZIP_PATH}" >&2
    exit 1
  fi
  IFS='|' read -r CANONICAL _NAME ASSET INSTALL_DIR AGENT_DIR BUNDLE _UI RESTART <<< "$(resolve_spec "${TARGETS[0]}")"
  SIBLING_SUMS="$(dirname "$ZIP_PATH")/SHA256SUMS.txt"
  verify_zip_sha256 "$ZIP_PATH" "$SIBLING_SUMS"
  VER_CLEAN="$(extract_version_from_zip_name "$(basename "$ZIP_PATH")")"

  EXTRACT_DIR="${TMP_DIR}/extract-${CANONICAL}"
  extract_zip "$ZIP_PATH" "$EXTRACT_DIR"
  mkdir -p "$INSTALL_DIR"
  cp -a "${EXTRACT_DIR}/." "$INSTALL_DIR/"

  cat > "${INSTALL_DIR}/.memloom-install.json" <<EOF
{
  "platform": "${CANONICAL}",
  "version": "${VER_CLEAN}",
  "installedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "sourceBundle": "${BUNDLE}",
  "installer": "github-offline-zip"
}
EOF

  apply_host_hooks "$CANONICAL" "$INSTALL_DIR"
  echo "Installed Memloom offline ZIP (${VER_CLEAN}) for [${CANONICAL}] -> ${INSTALL_DIR}"
  SUMMARY_ROWS+=("${CANONICAL}|${VER_CLEAN}|${INSTALL_DIR}|${LAST_HOOK_NOTE}|${RESTART}")
elif [ -n "$OFFLINE_DIR" ]; then
  MODE_LABEL="Offline Release Directory"
  if [ ! -d "$OFFLINE_DIR" ]; then
    echo "Offline directory not found: ${OFFLINE_DIR}" >&2
    exit 1
  fi
  DIR_SUMS="${OFFLINE_DIR}/SHA256SUMS.txt"
  for target in "${TARGETS[@]}"; do
    IFS='|' read -r CANONICAL _NAME ASSET INSTALL_DIR AGENT_DIR BUNDLE _UI RESTART <<< "$(resolve_spec "$target")"
    MATCHED_ZIP="$(ls -1 "${OFFLINE_DIR}/${ASSET}"*.zip 2>/dev/null | sort -V -r | head -n 1 || true)"
    if [ -z "$MATCHED_ZIP" ] || [ ! -f "$MATCHED_ZIP" ]; then
      echo "No offline ZIP matching '${ASSET}*.zip' found in ${OFFLINE_DIR}" >&2
      exit 1
    fi
    verify_zip_sha256 "$MATCHED_ZIP" "$DIR_SUMS"
    VER_CLEAN="$(extract_version_from_zip_name "$(basename "$MATCHED_ZIP")")"

    EXTRACT_DIR="${TMP_DIR}/extract-${CANONICAL}"
    extract_zip "$MATCHED_ZIP" "$EXTRACT_DIR"
    mkdir -p "$INSTALL_DIR"
    cp -a "${EXTRACT_DIR}/." "$INSTALL_DIR/"

    cat > "${INSTALL_DIR}/.memloom-install.json" <<EOF
{
  "platform": "${CANONICAL}",
  "version": "${VER_CLEAN}",
  "installedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "sourceBundle": "${BUNDLE}",
  "installer": "github-offline-zip"
}
EOF

    apply_host_hooks "$CANONICAL" "$INSTALL_DIR"
    echo "Installed Memloom offline ZIP (${VER_CLEAN}) for [${CANONICAL}] -> ${INSTALL_DIR}"
    SUMMARY_ROWS+=("${CANONICAL}|${VER_CLEAN}|${INSTALL_DIR}|${LAST_HOOK_NOTE}|${RESTART}")
  done
else
  TAG="$(resolve_tag)"
  VER_CLEAN="${TAG#v}"
  MODE_LABEL="Online GitHub Release (${TAG})"
  SUMS_PATH="${TMP_DIR}/SHA256SUMS.txt"
  curl -fsSL "https://github.com/${REPO}/releases/download/${TAG}/SHA256SUMS.txt" -o "$SUMS_PATH"

  for target in "${TARGETS[@]}"; do
    IFS='|' read -r CANONICAL _NAME ASSET INSTALL_DIR AGENT_DIR BUNDLE _UI RESTART <<< "$(resolve_spec "$target")"
    ZIP_NAME="${ASSET}-${TAG}.zip"
    ZIP_PATH_TMP="${TMP_DIR}/${ZIP_NAME}"
    echo "Downloading ${ZIP_NAME} (${TAG})..."
    curl -fsSL "https://github.com/${REPO}/releases/download/${TAG}/${ZIP_NAME}" -o "$ZIP_PATH_TMP"
    verify_zip_sha256 "$ZIP_PATH_TMP" "$SUMS_PATH"

    EXTRACT_DIR="${TMP_DIR}/extract-${CANONICAL}"
    extract_zip "$ZIP_PATH_TMP" "$EXTRACT_DIR"
    mkdir -p "$INSTALL_DIR"
    cp -a "${EXTRACT_DIR}/." "$INSTALL_DIR/"

    cat > "${INSTALL_DIR}/.memloom-install.json" <<EOF
{
  "platform": "${CANONICAL}",
  "version": "${VER_CLEAN}",
  "installedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "sourceBundle": "${BUNDLE}",
  "installer": "github-release"
}
EOF

    apply_host_hooks "$CANONICAL" "$INSTALL_DIR"
    echo "Installed Memloom ${TAG} plugin for [${CANONICAL}] -> ${INSTALL_DIR}"
    SUMMARY_ROWS+=("${CANONICAL}|${VER_CLEAN}|${INSTALL_DIR}|${LAST_HOOK_NOTE}|${RESTART}")
  done
fi

print_summary "$MODE_LABEL"
