#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  *Username*|*username*)
    printf '%s\n' 'x-access-token'
    ;;
  *Password*|*password*)
    printf '%s\n' "${GH_TOKEN:-${GITHUB_TOKEN:-}}"
    ;;
  *)
    printf '\n'
    ;;
esac
