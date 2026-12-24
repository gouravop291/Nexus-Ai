#!/usr/bin/env bash
# Installs a daily cron job that runs the pipeline at a configurable time.
#
# Desktop / server:
#   ./scheduler/install_cron.sh 9 30        # daily at 09:30 local
#   crontab -l | grep lord-shorts           # verify
#
# Termux: a cron daemon is not always running on Android. Two options:
#   1. `pkg install cronie` and start `cronies &` (survives only while the
#      app runs; pair with Termux:Boot to autostart).
#   2. Schedule this wrapper from Termux:Boot / a task plugin instead.
# The command that gets installed is the same either way.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Read SCHEDULE_HOUR / SCHEDULE_MINUTE from .env when no positional arg given.
env_val() { grep -E "^$1=" "$ROOT/.env" 2>/dev/null | head -1 | cut -d= -f2-; }

HOUR="${1:-$(env_val SCHEDULE_HOUR)}"
MINUTE="${2:-$(env_val SCHEDULE_MINUTE)}"
HOUR="${HOUR:-18}"
MINUTE="${MINUTE:-0}"

MODE="${LORD_SHORTS_MODE:-mix}"
COUNT="${LORD_SHORTS_COUNT:-1}"

CMD="/bin/bash $ROOT/scheduler/run_job.sh --mode $MODE --count $COUNT"

TMP="$(mktemp)"
crontab -l 2>/dev/null | grep -v "lord-shorts/run_job.sh" > "$TMP" || true
echo "$MINUTE $HOUR * * * $CMD >> $ROOT/data/cron.log 2>&1" >> "$TMP"
crontab "$TMP"
rm -f "$TMP"

echo "Cron installed: daily at ${HOUR}:${MINUTE} ($MODE, count=$COUNT)"
echo "Verify with: crontab -l"
