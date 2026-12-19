#!/usr/bin/env bash
# Project setup script for Orca per-workspace environments (and local dev shells).
# Runs from the repository root inside the workspace environment.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi

npm run build
