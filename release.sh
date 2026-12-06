#!/usr/bin/env sh
# Memloom 双轨自动化发版与多平台离线分发入口（macOS / Linux / Git Bash，支持绝对路径调用）
# 例: /path/to/memloom/release.sh --mode split | --mode github | --mode npm-only | --mode pack | --mode check
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
exec node scripts/release.mjs "$@"
