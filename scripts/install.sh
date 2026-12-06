#!/usr/bin/env bash
set -euo pipefail

PLATFORM="${1:-antigravity}"
VERSION="latest"
REPO="hongmaple0820/memloom"

shift || true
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
    *)
      shift
      ;;
  esac
done

resolve_tag() {
  if [ "$VERSION" = "latest" ]; then
    curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" | node -e '
      let s = "";
      process.stdin.on("data", c => s += c);
      process.stdin.on("end", () => {
        const j = JSON.parse(s);
        if (!j.tag_name) process.exit(1);
        process.stdout.write(String(j.tag_name));
      });
    '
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
  local raw="$(printf "%s" "$1" | tr '[:upper:]' '[:lower:]')"
  case "$raw" in
    antigravity|agy)
      echo "antigravity|memloom-antigravity|${HOME}/.gemini/config/plugins/memloom|${HOME}/.gemini|plugin-bundle" ;;
    zcode)
      echo "zcode|memloom-zcode|${HOME}/.zcode/plugins/memloom|${HOME}/.zcode|zcode-plugin" ;;
    dsh|deepseek-harness)
      echo "dsh|memloom-dsh|${HOME}/.dsh/plugins/dsh-memloom-bridge|${HOME}/.dsh|dsh-plugin" ;;
    claude-code|claude)
      echo "claude-code|memloom-claude-code|${HOME}/.claude/plugins/memloom|${HOME}/.claude|claude-plugin" ;;
    codex)
      echo "codex|memloom-codex|${HOME}/.codex/plugins/memloom|${HOME}/.codex|codex-plugin" ;;
    codebuddy)
      echo "codebuddy|memloom-codebuddy|${HOME}/.codebuddy/plugins/memloom|${HOME}/.codebuddy|codebuddy-plugin" ;;
    workbuddy)
      echo "workbuddy|memloom-codebuddy|${HOME}/.workbuddy/plugins/memloom|${HOME}/.workbuddy|codebuddy-plugin" ;;
    opencode)
      echo "opencode|memloom-opencode|${HOME}/.config/opencode/plugins/memloom|${HOME}/.config/opencode|opencode-plugin" ;;
    magpie)
      echo "magpie|memloom-magpie|${HOME}/.config/magpie/memloom-plugin|${HOME}/.config/magpie|magpie-plugin" ;;
    *)
      echo "Unsupported platform: $1" >&2
      exit 1 ;;
  esac
}

TAG="$(resolve_tag)"
VER_CLEAN="${TAG#v}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

SUMS_PATH="${TMP_DIR}/SHA256SUMS.txt"
curl -fsSL "https://github.com/${REPO}/releases/download/${TAG}/SHA256SUMS.txt" -o "$SUMS_PATH"

TARGETS=()
if [ "$PLATFORM" = "all" ]; then
  for cand in antigravity zcode dsh claude-code codex codebuddy workbuddy opencode magpie; do
    IFS='|' read -r _id _asset _dir agent_dir _bundle <<< "$(resolve_spec "$cand")"
    if [ -d "$agent_dir" ]; then TARGETS+=("$cand"); fi
  done
  if [ "${#TARGETS[@]}" -eq 0 ]; then TARGETS=("antigravity"); fi
else
  TARGETS=("$PLATFORM")
fi

for target in "${TARGETS[@]}"; do
  IFS='|' read -r CANONICAL ASSET INSTALL_DIR AGENT_DIR BUNDLE <<< "$(resolve_spec "$target")"
  ZIP_NAME="${ASSET}-${TAG}.zip"
  ZIP_PATH="${TMP_DIR}/${ZIP_NAME}"
  echo "Downloading ${ZIP_NAME} (${TAG})..."
  curl -fsSL "https://github.com/${REPO}/releases/download/${TAG}/${ZIP_NAME}" -o "$ZIP_PATH"

  EXPECTED_HASH="$(awk -v f="$ZIP_NAME" '$2 == f {print tolower($1); exit}' "$SUMS_PATH")"
  if [ -n "$EXPECTED_HASH" ]; then
    ACTUAL_HASH="$(sha256_file "$ZIP_PATH")"
    if [ "$EXPECTED_HASH" != "$ACTUAL_HASH" ]; then
      echo "SHA-256 mismatch for ${ZIP_NAME}: expected ${EXPECTED_HASH}, got ${ACTUAL_HASH}" >&2
      exit 1
    fi
  fi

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
  "installer": "github-release"
}
EOF

  if [ "$CANONICAL" = "dsh" ]; then
    PATCH_DIR="${HOME}/.dsh/profiles/desktop"
    PATCH_FILE="${PATCH_DIR}/cordis.patch.yml"
    mkdir -p "$PATCH_DIR"
    if [ ! -f "$PATCH_FILE" ] || ! grep -q "dsh-memloom-bridge" "$PATCH_FILE"; then
      printf "\n- insert:\n    - id: memloom-bridge\n      name: dsh-memloom-bridge\n" >> "$PATCH_FILE"
    fi
  fi

  if [ "$CANONICAL" = "magpie" ]; then
    PLUGINS_JSON="${HOME}/.config/magpie/plugins.json"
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
    ' "$PLUGINS_JSON" "$INSTALL_DIR"
  fi

  echo "Installed Memloom ${TAG} plugin for [${CANONICAL}] -> ${INSTALL_DIR}"
done
