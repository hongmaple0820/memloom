#!/usr/bin/env bash
# Orca recipe destroy: remove the workspace container and its known_hosts entry.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=orca-docker-lib.sh
source "$SCRIPT_DIR/orca-docker-lib.sh"

read_payload
docker_require
recipe_config

RESOURCE_ID="$(payload_get recipeResult.userData.resourceId)"
PAYLOAD_ENDPOINT="$(payload_get recipeResult.userData.endpoint)"
PAYLOAD_HOST_KEY="$(payload_get recipeResult.userData.hostKey)"

NAME="$RESOURCE_ID"
if [ -z "$NAME" ]; then
  # Fallback when destroy is invoked without the stored recipe result.
  NAME="$(docker ps -aq \
    --filter "label=orca.instance-id=$INSTANCE_ID" \
    --filter "label=orca.recipe-id=$RECIPE_ID" | head -n 1 || true)"
fi
if [ -z "$NAME" ] && container_exists "$CONTAINER_NAME"; then
  NAME="$CONTAINER_NAME"
fi

if [ -z "$NAME" ] || ! container_exists "$NAME"; then
  log "Container not found; nothing to destroy"
  exit 0
fi

PORT="$(container_port "$NAME" || true)"
ENDPOINT="$PAYLOAD_ENDPOINT"
if [ -z "$ENDPOINT" ] && [ -n "$PORT" ]; then
  ENDPOINT="$(ssh_host_endpoint "$PORT")"
fi
KEY_LINE="$PAYLOAD_HOST_KEY"
if [ -z "$KEY_LINE" ] && container_running "$NAME"; then
  KEY_LINE="$(container_host_key_line "$NAME" || true)"
fi
if [ -n "$ENDPOINT" ] && [ -n "$KEY_LINE" ]; then
  BLOB="$(printf '%s' "$KEY_LINE" | awk '{print $2}')"
  # Remove the endpoint entry only when it still matches this container's key.
  known_hosts_remove "$ENDPOINT" "$BLOB"
fi

log "Removing container $NAME"
docker rm -f "$NAME" >/dev/null 2>&1 || true
if container_exists "$NAME"; then
  log "Container $NAME still exists after removal"
  exit 1
fi
