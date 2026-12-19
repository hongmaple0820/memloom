#!/usr/bin/env bash
# Orca recipe suspend: stop the workspace container, preserving its filesystem and port.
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
  log "Container $NAME does not exist; nothing to suspend"
  exit 0
fi

if container_running "$NAME"; then
  log "Stopping container $NAME"
  docker stop -t 30 "$NAME" >/dev/null
else
  log "Container $NAME is already stopped"
fi
