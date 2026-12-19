#!/usr/bin/env bash
# One-time agent sign-in container, then commit it as the authenticated workspace image.
#
# Usage:
#   bash scripts/orca-vm/orca-docker-base-auth.sh            # boot auth container + print instructions
#   bash scripts/orca-vm/orca-docker-base-auth.sh --commit   # verify sign-in, clean runtime files, commit image
#
# The GitHub token is passed only as an ephemeral `docker run -e` value and removed from
# the container before the image is committed, so no secret is baked into the image.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=orca-docker-lib.sh
source "$SCRIPT_DIR/orca-docker-lib.sh"

MODE="${1:-}"
docker_require
recipe_config

commit_auth_image() {
  if ! container_exists "$AUTH_CONTAINER_NAME"; then
    log "Auth container $AUTH_CONTAINER_NAME not found; run without --commit first"
    exit 1
  fi
  if ! container_running "$AUTH_CONTAINER_NAME"; then
    docker start "$AUTH_CONTAINER_NAME" >/dev/null
  fi

  log "Verifying coding agent installation and sign-in state"
  docker exec -u orca -e HOME=/home/orca "$AUTH_CONTAINER_NAME" claude --version >&2
  if ! docker exec -u orca -e HOME=/home/orca "$AUTH_CONTAINER_NAME" bash -lc '
      test -s "$HOME/.claude/.credentials.json" ||
      grep -q "\"oauthAccount\"" "$HOME/.claude.json" 2>/dev/null
    '; then
    log "No Claude Code sign-in state found in $AUTH_CONTAINER_NAME."
    log "Run the login command shown by this script inside the container, then retry --commit."
    exit 1
  fi

  log "Removing runtime SSH keys, authorized_keys, session env, and shell history before commit"
  docker exec "$AUTH_CONTAINER_NAME" bash -lc '
    rm -f /etc/ssh/ssh_host_* \
          /home/orca/.ssh/authorized_keys \
          /home/orca/.ssh/environment \
          /home/orca/.bash_history
  ' >&2

  docker stop "$AUTH_CONTAINER_NAME" >/dev/null 2>&1 || true
  log "Committing authenticated image $AUTH_IMAGE"
  docker commit \
    --change='ENTRYPOINT ["/usr/local/bin/orca-docker-ssh-entrypoint"]' \
    "$AUTH_CONTAINER_NAME" "$AUTH_IMAGE" >/dev/null
  docker rm -f "$AUTH_CONTAINER_NAME" >/dev/null 2>&1 || true

  ENTRYPOINT="$(docker image inspect -f '{{json .Config.Entrypoint}}' "$AUTH_IMAGE")"
  case "$ENTRYPOINT" in
    *"/usr/local/bin/orca-docker-ssh-entrypoint"*) ;;
    *)
      log "Committed image has unexpected entrypoint: $ENTRYPOINT"
      exit 1
      ;;
  esac

  log "Validating committed image has no host keys or session env"
  docker run --rm --entrypoint bash "$AUTH_IMAGE" -c '
    set -e
    test ! -e /etc/ssh/ssh_host_ed25519_key
    test ! -e /home/orca/.ssh/environment
    test ! -e /home/orca/.ssh/authorized_keys
    claude --version >/dev/null
  ' >&2

  orca_util state-set "$STATE_FILE_WIN" \
    "provider=docker" \
    "baseName=$BASE_IMAGE" \
    "snapshotId=$AUTH_IMAGE" \
    "authSourceSnapshotId=$BASE_IMAGE" \
    "projectRoot=$PROJECT_ROOT" \
    "repoUrl=$REPO_URL" \
    "repoRef=$REPO_REF" \
    "sshUser=$SSH_USER" \
    "port=22"
  orca_util state-dump "$STATE_FILE_WIN"
}

if [ "$MODE" = "--commit" ]; then
  commit_auth_image
  exit 0
fi

if ! docker image inspect "$BASE_IMAGE" >/dev/null 2>&1; then
  log "Base image '$BASE_IMAGE' not found; run: bash scripts/orca-vm/orca-docker-base-snapshot.sh"
  exit 1
fi

TOKEN="$(resolve_host_token)"
if [ -z "$TOKEN" ]; then
  log "No GitHub token available: set GH_TOKEN/GITHUB_TOKEN or run 'gh auth login' on the host."
  exit 1
fi

ensure_ssh_key
PUBKEY="$(cat "$SSH_KEY_PUB")"
docker rm -f "$AUTH_CONTAINER_NAME" >/dev/null 2>&1 || true

log "Starting auth container $AUTH_CONTAINER_NAME from $BASE_IMAGE"
docker run -d \
  --name "$AUTH_CONTAINER_NAME" \
  --hostname "$AUTH_CONTAINER_NAME" \
  --init \
  -p 127.0.0.1::22 \
  -e "ORCA_SSH_PUBLIC_KEY=$PUBKEY" \
  -e "GH_TOKEN=$TOKEN" \
  -e "GIT_TERMINAL_PROMPT=0" \
  "$BASE_IMAGE" >/dev/null

sleep 2
if ! container_running "$AUTH_CONTAINER_NAME"; then
  log "Auth container exited immediately; logs:"
  docker logs "$AUTH_CONTAINER_NAME" >&2 2>&1 || true
  exit 1
fi

log "Auth container '$AUTH_CONTAINER_NAME' is running."
log "Complete the Claude Code sign-in inside the container, for example:"
log "  docker exec -it -u orca -e HOME=/home/orca $AUTH_CONTAINER_NAME claude"
log "Use subscription/OAuth login (or console login) and accept the prompts, then exit claude."
log "You can also verify the repository checkout with:"
log "  docker exec -it -u orca -e HOME=/home/orca $AUTH_CONTAINER_NAME bash -lc 'git -C /home/orca ls-remote https://github.com/hongmaple0820/memloom.git HEAD'"
log ""
log "After sign-in is complete, commit the authenticated image with:"
log "  bash scripts/orca-vm/orca-docker-base-auth.sh --commit"

if [ -t 0 ] && [ -t 1 ]; then
  printf '%s' "Press Enter here when sign-in is complete to commit the image (Ctrl+C to abort)... " >&2
  read -r _
  commit_auth_image
fi
