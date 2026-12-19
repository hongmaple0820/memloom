#!/usr/bin/env bash
# Shared helpers for the local-docker-ssh Orca per-workspace environment recipe.
# Sourced by the lifecycle and snapshot scripts; not executed directly.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UTIL="$SCRIPT_DIR/orca-docker-util.cjs"
STATE_FILE="$SCRIPT_DIR/docker-state.json"
SSH_DIR="$SCRIPT_DIR/ssh"
SSH_KEY="$SSH_DIR/orca_ed25519"
SSH_KEY_PUB="$SSH_KEY.pub"
KNOWN_HOSTS_POSIX="$HOME/.ssh/known_hosts"

DEFAULT_BASE_IMAGE="orca-memloom-base:local"
DEFAULT_AUTH_IMAGE="orca-memloom-auth:local"
DEFAULT_PROJECT_ROOT="/home/orca/memloom"
DEFAULT_REPO_URL="https://github.com/hongmaple0820/memloom.git"
DEFAULT_REPO_REF="main"
DEFAULT_SSH_USER="orca"
AUTH_CONTAINER_NAME="orca-memloom-auth-setup"

log() {
  printf '%s\n' "$*" >&2
}

win_path() {
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -m "$1"
  else
    printf '%s' "$1"
  fi
}

UTIL_WIN="$(win_path "$UTIL")"

# Windows node must not receive MSYS path conversion for POSIX-looking values (e.g. container projectRoot).
orca_util() {
  MSYS_NO_PATHCONV=1 node "$UTIL_WIN" "$@"
}
STATE_FILE_WIN="$(win_path "$STATE_FILE")"

state_get() {
  orca_util state-get "$STATE_FILE_WIN" "$1" 2>/dev/null || true
}

payload_get() {
  if [ -n "${PAYLOAD:-}" ]; then
    printf '%s' "$PAYLOAD" | orca_util payload-get "$1" 2>/dev/null || true
  fi
}

# Lifecycle scripts receive a JSON payload on stdin when Orca invokes them.
read_payload() {
  PAYLOAD=""
  if [ ! -t 0 ]; then
    PAYLOAD="$(cat || true)"
  fi
}

sanitize_name() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9_.-]+/-/g; s/^-+//; s/-+$//'
}

container_name() {
  local recipe="$1" instance="$2" name hash
  name="orca-$(sanitize_name "$recipe")-$(sanitize_name "$instance")"
  if [ "${#name}" -gt 60 ]; then
    hash="$(printf '%s' "$name" | sha256sum | cut -c1-8)"
    name="${name:0:48}-${hash}"
  fi
  printf '%s' "$name"
}

# Resolve configuration from env -> state file -> fallback defaults.
recipe_config() {
  RECIPE_ID="${ORCA_RECIPE_ID:-local-docker-ssh}"
  INSTANCE_ID="${ORCA_VM_INSTANCE_ID:-}"
  if [ -z "$INSTANCE_ID" ]; then
    INSTANCE_ID="$(payload_get instanceId)"
  fi
  if [ -z "$INSTANCE_ID" ]; then
    INSTANCE_ID="manual"
  fi

  BASE_IMAGE="${ORCA_VM_BASE_IMAGE:-$(state_get baseName)}"
  BASE_IMAGE="${BASE_IMAGE:-$DEFAULT_BASE_IMAGE}"
  AUTH_IMAGE="${ORCA_VM_AUTH_IMAGE:-$(state_get snapshotId)}"
  AUTH_IMAGE="${AUTH_IMAGE:-$DEFAULT_AUTH_IMAGE}"
  PROJECT_ROOT="${ORCA_VM_PROJECT_ROOT:-$(state_get projectRoot)}"
  PROJECT_ROOT="${PROJECT_ROOT:-$DEFAULT_PROJECT_ROOT}"
  SSH_USER="${ORCA_VM_SSH_USER:-$(state_get sshUser)}"
  SSH_USER="${SSH_USER:-$DEFAULT_SSH_USER}"

  if [ -n "${ORCA_VM_REPO_URL:-}" ]; then
    REPO_URL="$ORCA_VM_REPO_URL"
  elif [ -n "$(state_get repoUrl)" ]; then
    REPO_URL="$(state_get repoUrl)"
  elif printf '%s' "${ORCA_REPO_URL:-}" | grep -Eq '^(https?://|ssh://|git@)'; then
    REPO_URL="$ORCA_REPO_URL"
  else
    REPO_URL="$DEFAULT_REPO_URL"
  fi

  REPO_REF="${ORCA_VM_REPO_REF:-${ORCA_REPO_REF:-$(state_get repoRef)}}"
  REPO_REF="${REPO_REF:-$DEFAULT_REPO_REF}"

  CONTAINER_NAME="$(container_name "$RECIPE_ID" "$INSTANCE_ID")"
  KNOWN_HOSTS_WIN="$(win_path "$KNOWN_HOSTS_POSIX")"
  SSH_KEY_WIN="$(win_path "$SSH_KEY")"
}

docker_require() {
  command -v docker >/dev/null 2>&1 || {
    log "docker CLI not found on PATH"
    exit 1
  }
  docker info >/dev/null 2>&1 || {
    log "Docker daemon is not running; start Docker Desktop and retry"
    exit 1
  }
}

ensure_ssh_key() {
  mkdir -p "$SSH_DIR"
  if [ ! -s "$SSH_KEY" ] || [ ! -s "$SSH_KEY_PUB" ]; then
    rm -f "$SSH_KEY" "$SSH_KEY_PUB"
    log "Generating repo-local workspace SSH key in $SSH_DIR"
    ssh-keygen -q -t ed25519 -N "" -C "orca-workspace-${RECIPE_ID:-local}" -f "$SSH_KEY" >&2
  fi
  chmod 600 "$SSH_KEY" 2>/dev/null || true
  chmod 644 "$SSH_KEY_PUB" 2>/dev/null || true
  if [ ! -s "$SSH_KEY_PUB" ]; then
    ssh-keygen -y -f "$SSH_KEY" > "$SSH_KEY_PUB"
  fi
}

# Token is passed to the container only as an ephemeral `docker run -e` value.
resolve_host_token() {
  local token="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
  if [ -z "$token" ] && command -v gh >/dev/null 2>&1; then
    token="$(gh auth token 2>/dev/null || true)"
  fi
  printf '%s' "$token"
}

container_exists() {
  docker inspect "$1" >/dev/null 2>&1
}

container_running() {
  [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null || true)" = "true" ]
}

container_port() {
  local out
  out="$(docker port "$1" 22/tcp 2>/dev/null | head -n 1 || true)"
  out="${out##*:}"
  case "$out" in
    ''|*[!0-9]*) return 1 ;;
  esac
  printf '%s' "$out"
}

container_host_key_line() {
  docker exec "$1" cat /etc/ssh/ssh_host_ed25519_key.pub 2>/dev/null | awk 'NR==1 {print $1" "$2}'
}

ssh_host_endpoint() {
  printf '[127.0.0.1]:%s' "$1"
}

known_hosts_upsert() {
  local endpoint="$1" key_line="$2"
  mkdir -p "$(dirname "$KNOWN_HOSTS_POSIX")"
  touch "$KNOWN_HOSTS_POSIX"
  orca_util knownhosts-upsert "$KNOWN_HOSTS_WIN" "$endpoint" "$key_line"
}

known_hosts_remove() {
  local endpoint="$1" blob="$2"
  if [ -z "$endpoint" ] || [ -z "$blob" ] || [ ! -f "$KNOWN_HOSTS_POSIX" ]; then
    return 0
  fi
  orca_util knownhosts-remove "$KNOWN_HOSTS_WIN" "$endpoint" "$blob"
}

wait_for_sshd() {
  local name="$1" port="$2" attempt
  for attempt in $(seq 1 45); do
    if ssh -i "$SSH_KEY_WIN" -p "$port" \
        -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
        -o UserKnownHostsFile="$KNOWN_HOSTS_WIN" -o BatchMode=yes \
        -o ConnectTimeout=4 -o LogLevel=ERROR \
        "$SSH_USER@127.0.0.1" 'true' >/dev/null 2>&1; then
      return 0
    fi
    if ! container_running "$name"; then
      return 1
    fi
    sleep 2
  done
  return 1
}

emit_connection_result() {
  local port="$1" host_key_line="$2"
  local label="${ORCA_WORKSPACE_NAME:-local-docker-ssh}"
  orca_util emit-result "127.0.0.1" "$port" "$SSH_USER" "$SSH_KEY_WIN" \
    "$PROJECT_ROOT" "$label" "$CONTAINER_NAME" "$host_key_line"
}
