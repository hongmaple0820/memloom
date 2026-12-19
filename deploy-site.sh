#!/usr/bin/env sh
# Memloom 双托管站点部署入口（macOS / Linux / Git Bash，支持绝对路径调用）
# 例: /path/to/memloom/deploy-site.sh --target both --domain docs.example.com --dry-run
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
exec node scripts/deploy-site.mjs "$@"
