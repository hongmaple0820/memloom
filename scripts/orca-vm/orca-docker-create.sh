#!/usr/bin/env bash
# Orca recipe create: boot an ephemeral Docker container reachable over SSH,
# sync the repository into it, and print the SSH connection result JSON.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=orca-docker-lib.sh
source "$SCRIPT_DIR/orca-docker-lib.sh"

read_payload
docker_require
recipe_config
ensure_ssh_key

if ! docker image inspect "$AUTH_IMAGE" >/dev/null 2>&1; then
  log "Authenticated workspace image '$AUTH_IMAGE' not found."
  log "Build the base image and complete the one-time sign-in first:"
  log "  bash scripts/orca-vm/orca-docker-base-snapshot.sh"
  log "  bash scripts/orca-vm/orca-docker-base-auth.sh"
  exit 1
fi

TOKEN="$(resolve_host_token)"
if [ -z "$TOKEN" ]; then
  log "No GitHub token available: set GH_TOKEN/GITHUB_TOKEN or run 'gh auth login' on the host."
  exit 1
fi

PUBKEY="$(cat "$SSH_KEY_PUB")"
# Idempotent create: drop a stale container with the same deterministic name.
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

cleanup_failed_create() {
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    log "create failed (exit $rc); recent container logs:"
    docker logs "$CONTAINER_NAME" >&2 2>&1 || true
    docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  fi
}
trap cleanup_failed_create EXIT

log "Starting workspace container $CONTAINER_NAME from $AUTH_IMAGE"
docker run -d \
  --name "$CONTAINER_NAME" \
  --hostname "$CONTAINER_NAME" \
  --init \
  --label "orca.instance-id=$INSTANCE_ID" \
  --label "orca.recipe-id=$RECIPE_ID" \
  --label "orca.project-root=$PROJECT_ROOT" \
  --label "orca.ssh-user=$SSH_USER" \
  -p 127.0.0.1::22 \
  -e "ORCA_SSH_PUBLIC_KEY=$PUBKEY" \
  -e "GH_TOKEN=$TOKEN" \
  -e "GIT_TERMINAL_PROMPT=0" \
  "$AUTH_IMAGE" >/dev/null

PORT="$(container_port "$CONTAINER_NAME")" || {
  log "Could not read published SSH port for $CONTAINER_NAME"
  exit 1
}
HOST_KEY_LINE="$(container_host_key_line "$CONTAINER_NAME")"
if [ -z "$HOST_KEY_LINE" ]; then
  log "Could not read SSH host key from $CONTAINER_NAME"
  exit 1
fi
ENDPOINT="$(ssh_host_endpoint "$PORT")"
known_hosts_upsert "$ENDPOINT" "$HOST_KEY_LINE"

if ! wait_for_sshd "$CONTAINER_NAME" "$PORT"; then
  log "sshd did not become ready on 127.0.0.1:$PORT"
  exit 1
fi

log "Syncing repository $REPO_URL (ref: $REPO_REF) into $PROJECT_ROOT"
SYNC_SCRIPT='
set -euo pipefail
export GIT_TERMINAL_PROMPT=0
mkdir -p "$(dirname "$project_root")"
if [ ! -d "$project_root/.git" ]; then
  git clone "$repo_url" "$project_root"
fi
cd "$project_root"
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$repo_url"
else
  git remote add origin "$repo_url"
fi
git fetch --prune origin "$repo_ref"
git checkout -B "$repo_ref" FETCH_HEAD
git reset --hard FETCH_HEAD
marker="$project_root/.git/orca-setup-commit"
head_sha="$(git rev-parse HEAD)"
if [ "$(cat "$marker" 2>/dev/null || true)" != "$head_sha" ]; then
  if [ -f scripts/orca-vm/setup.sh ]; then
    bash scripts/orca-vm/setup.sh
  fi
  printf "%s\n" "$head_sha" > "$marker"
fi
'
REMOTE_CMD="$(printf 'project_root=%q repo_url=%q repo_ref=%q bash -lc %q' \
  "$PROJECT_ROOT" "$REPO_URL" "$REPO_REF" "$SYNC_SCRIPT")"
ssh -i "$SSH_KEY_WIN" -p "$PORT" \
  -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$KNOWN_HOSTS_WIN" -o BatchMode=yes \
  -o LogLevel=ERROR \
  "$SSH_USER@127.0.0.1" "$REMOTE_CMD" >&2

emit_connection_result "$PORT" "$HOST_KEY_LINE"
