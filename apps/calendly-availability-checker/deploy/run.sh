#!/usr/bin/env bash
# Wrapper used by cron (and safe to run manually) to execute one Calendly
# availability check with the app's .env loaded.
#
# Usage: deploy/run.sh
#
# Exits non-zero on failure so cron logs/alerts on failed runs; never crashes
# on missing optional config (the app itself validates required vars for the
# providers actually selected).
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source ".env"
  set +a
else
  echo "[run.sh] warning: no .env found in $APP_DIR — set DRY_RUN=1 or export vars before running" >&2
fi

exec pnpm dev
