#!/usr/bin/env bash
# Orca recipe resume: start the suspended workspace container and re-emit its SSH connection.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=orca-docker-lib.sh
source "$SCRIPT_DIR/orca-docker-lib.sh"

read_payload
docker_require
recipe_config

RESOURCE_ID="$(payload_get recipeResult.userData.resourceId)"
NAME="${RESOURCE_ID:-$CONTAINER_NAME}"

if ! container_exists "$NAME"; then
  log "Container $NAME does not exist anymore; recreate the workspace instead of resuming"
  exit 1
fi

if ! container_running "$NAME"; then
  log "Starting container $NAME"
  docker start "$NAME" >/dev/null
fi

# Per-workspace config is stored as container labels so resume is self-contained.
LABEL_PROJECT_ROOT="$(docker inspect -f '{{index .Config.Labels "orca.project-root"}}' "$NAME" 2>/dev/null || true)"
LABEL_SSH_USER="$(docker inspect -f '{{index .Config.Labels "orca.ssh-user"}}' "$NAME" 2>/dev/null || true)"
if [ -n "$LABEL_PROJECT_ROOT" ] && [ "$LABEL_PROJECT_ROOT" != "<no value>" ]; then
  PROJECT_ROOT="$LABEL_PROJECT_ROOT"
fi
if [ -n "$LABEL_SSH_USER" ] && [ "$LABEL_SSH_USER" != "<no value>" ]; then
  SSH_USER="$LABEL_SSH_USER"
fi

ensure_ssh_key
PORT="$(container_port "$NAME")" || {
  log "Could not read published SSH port for $NAME"
  exit 1
}
HOST_KEY_LINE="$(container_host_key_line "$NAME")"
if [ -z "$HOST_KEY_LINE" ]; then
  log "Could not read SSH host key from $NAME"
  exit 1
fi
# Verify the container's current host key and (re)record only this endpoint.
known_hosts_upsert "$(ssh_host_endpoint "$PORT")" "$HOST_KEY_LINE"

if ! wait_for_sshd "$NAME" "$PORT"; then
  log "sshd did not become ready on 127.0.0.1:$PORT"
  exit 1
fi

emit_connection_result "$PORT" "$HOST_KEY_LINE"
