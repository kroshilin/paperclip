#!/usr/bin/env bash
# Installs (or updates) the hourly cron entry for this checker in the current
# user's crontab. Idempotent: re-running replaces the previous entry instead
# of duplicating it.
#
# Usage: bash deploy/install-cron.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SCRIPT="$APP_DIR/deploy/run.sh"
LOG_FILE="${CALENDLY_CHECKER_LOG:-/var/log/calendly-checker.log}"
MARKER="# calendly-availability-checker (managed by deploy/install-cron.sh)"
LINE="0 * * * * $RUN_SCRIPT >> $LOG_FILE 2>&1 $MARKER"

chmod +x "$RUN_SCRIPT"

if [ ! -f "$APP_DIR/.env" ]; then
  echo "warning: $APP_DIR/.env does not exist yet." >&2
  echo "Copy .env.example to .env and fill in real credentials before relying on this cron job — until then, hourly runs will fail with a clear 'Missing required environment variable' error (logged, no crash, no false alerts)." >&2
fi

existing="$(crontab -l 2>/dev/null || true)"
filtered="$(printf '%s\n' "$existing" | grep -vF "$MARKER" || true)"
printf '%s\n%s\n' "$filtered" "$LINE" | grep -v '^$' | crontab -

echo "Installed hourly cron entry:"
echo "  $LINE"
echo "Verify with: crontab -l"
