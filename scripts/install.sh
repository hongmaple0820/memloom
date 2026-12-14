#!/usr/bin/env bash
set -euo pipefail

PLATFORM="${1:-antigravity}"
VERSION="latest"
REPO="hongmaple0820/memloom"
ZIP_PATH=""
OFFLINE_DIR=""
HOME_DIR="${HOME}"

if [ $# -gt 0 ] && [[ "$1" != --* ]]; then
  shift
fi

while [ $# -gt 0 ]; do
  case "$1" in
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
    *)
      shift
      ;;
  esac
done

resolve_tag() {
  if [ "$VERSION" = "latest" ]; then
    local body
    if ! body="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null)"; then
      echo "No published GitHub Release found for '${REPO}'. Use --zip <file.zip> or --offline-dir <dir> for offline installation, or run: npx -y github:${REPO} install-plugin ${PLATFORM}" >&2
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
      echo "Failed to resolve GitHub Release tag for '${REPO}'. Use --zip / --offline-dir or npx -y github:${REPO} install-plugin ${PLATFORM}" >&2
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

resolve_spec() {
  local raw
  raw="$(printf "%s" "$1" | tr '[:upper:]' '[:lower:]')"
  case "$raw" in
    antigravity|agy)
      echo "antigravity|memloom-antigravity|${HOME_DIR}/.gemini/config/plugins/memloom|${HOME_DIR}/.gemini|plugin-bundle" ;;
    zcode)
      echo "zcode|memloom-zcode|${HOME_DIR}/.zcode/plugins/memloom|${HOME_DIR}/.zcode|zcode-plugin" ;;
    dsh|deepseek-harness)
      echo "dsh|memloom-dsh|${HOME_DIR}/.dsh/plugins/dsh-memloom-bridge|${HOME_DIR}/.dsh|dsh-plugin" ;;
    claude-code|claude)
      echo "claude-code|memloom-claude-code|${HOME_DIR}/.claude/plugins/memloom|${HOME_DIR}/.claude|claude-plugin" ;;
    codex)
      echo "codex|memloom-codex|${HOME_DIR}/.codex/plugins/memloom|${HOME_DIR}/.codex|codex-plugin" ;;
    codebuddy)
      echo "codebuddy|memloom-codebuddy|${HOME_DIR}/.codebuddy/plugins/memloom|${HOME_DIR}/.codebuddy|codebuddy-plugin" ;;
    workbuddy)
      echo "workbuddy|memloom-codebuddy|${HOME_DIR}/.workbuddy/plugins/memloom|${HOME_DIR}/.workbuddy|codebuddy-plugin" ;;
    opencode)
      echo "opencode|memloom-opencode|${HOME_DIR}/.config/opencode/plugins/memloom|${HOME_DIR}/.config/opencode|opencode-plugin" ;;
    magpie)
      echo "magpie|memloom-magpie|${HOME_DIR}/.config/magpie/memloom-plugin|${HOME_DIR}/.config/magpie|magpie-plugin" ;;
    *)
      echo "Unsupported platform: $1" >&2
      exit 1 ;;
  esac
}

apply_host_hooks() {
  local canonical="$1"
  local install_dir="$2"

  if [ "$canonical" = "dsh" ]; then
    local patch_dir="${HOME_DIR}/.dsh/profiles/desktop"
    local patch_file="${patch_dir}/cordis.patch.yml"
    mkdir -p "$patch_dir"
    if [ ! -f "$patch_file" ] || ! grep -Eq "@hongmaple0820/dsh-memloom|dsh-memloom-bridge" "$patch_file"; then
      printf "\n- insert:\n    - id: memloom\n      name: '@hongmaple0820/dsh-memloom'\n" >> "$patch_file"
    fi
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

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

TARGETS=()
if [ "$PLATFORM" = "all" ]; then
  if [ -n "$ZIP_PATH" ]; then
    echo "Cannot combine 'all' with --zip. Use --offline-dir <dir> for multi-platform offline installation." >&2
    exit 1
  fi
  for cand in antigravity zcode dsh claude-code codex codebuddy workbuddy opencode magpie; do
    IFS='|' read -r _id _asset _dir agent_dir _bundle <<< "$(resolve_spec "$cand")"
    if [ -d "$agent_dir" ]; then TARGETS+=("$cand"); fi
  done
  if [ "${#TARGETS[@]}" -eq 0 ]; then TARGETS=("antigravity"); fi
else
  TARGETS=("$PLATFORM")
fi

if [ -n "$ZIP_PATH" ]; then
  if [ ! -f "$ZIP_PATH" ]; then
    echo "Offline ZIP not found: ${ZIP_PATH}" >&2
    exit 1
  fi
  IFS='|' read -r CANONICAL ASSET INSTALL_DIR AGENT_DIR BUNDLE <<< "$(resolve_spec "${TARGETS[0]}")"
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
elif [ -n "$OFFLINE_DIR" ]; then
  if [ ! -d "$OFFLINE_DIR" ]; then
    echo "Offline directory not found: ${OFFLINE_DIR}" >&2
    exit 1
  fi
  DIR_SUMS="${OFFLINE_DIR}/SHA256SUMS.txt"
  for target in "${TARGETS[@]}"; do
    IFS='|' read -r CANONICAL ASSET INSTALL_DIR AGENT_DIR BUNDLE <<< "$(resolve_spec "$target")"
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
  done
else
  TAG="$(resolve_tag)"
  VER_CLEAN="${TAG#v}"
  SUMS_PATH="${TMP_DIR}/SHA256SUMS.txt"
  curl -fsSL "https://github.com/${REPO}/releases/download/${TAG}/SHA256SUMS.txt" -o "$SUMS_PATH"

  for target in "${TARGETS[@]}"; do
    IFS='|' read -r CANONICAL ASSET INSTALL_DIR AGENT_DIR BUNDLE <<< "$(resolve_spec "$target")"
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
  done
fi
