#!/usr/bin/env bash
# Build the base workspace image (tools + coding agent CLI, no credentials, no host keys).
# Hand-run once; prints the updated state JSON on stdout.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=orca-docker-lib.sh
source "$SCRIPT_DIR/orca-docker-lib.sh"

docker_require
recipe_config

CONTEXT_DIR="$SCRIPT_DIR/docker"
if [ ! -f "$CONTEXT_DIR/Dockerfile" ]; then
  log "Missing Dockerfile in $CONTEXT_DIR"
  exit 1
fi

log "Building base image $BASE_IMAGE from $CONTEXT_DIR"
docker build -t "$BASE_IMAGE" "$CONTEXT_DIR" >&2
IMAGE_ID="$(docker image inspect -f '{{.Id}}' "$BASE_IMAGE")"

log "Validating base image contents"
docker run --rm --entrypoint bash "$BASE_IMAGE" -c '
set -e
test ! -e /etc/ssh/ssh_host_ed25519_key
command -v sshd >/dev/null
command -v git >/dev/null
command -v node >/dev/null
command -v claude >/dev/null
claude --version >/dev/null
' >&2

orca_util state-set "$STATE_FILE_WIN" \
  "provider=docker" \
  "baseName=$BASE_IMAGE" \
  "authSourceSnapshotId=$IMAGE_ID" \
  "projectRoot=$PROJECT_ROOT" \
  "repoUrl=$REPO_URL" \
  "repoRef=$REPO_REF" \
  "sshUser=$SSH_USER" \
  "port=22"

orca_util state-dump "$STATE_FILE_WIN"
