#!/usr/bin/env bash
# =============================================================================
# lord-shorts daily pipeline wrapper.
#
# Safe to run from a cron job, a Termux boot service, or by hand. It:
#   * resolves the project root relative to this script (works on Termux,
#     Linux, and macOS, regardless of the caller's CWD),
#   * loads .env via python-dotenv inside the Python process,
#   * appends a timestamped run to data/pipeline.log,
#   * exits with the orchestrator's exit code (0 = all good).
#
# Usage:
#   ./scheduler/run_job.sh                 # default: mix mode, 1 item
#   ./scheduler/run_job.sh --mode mythology --count 3
#   ./scheduler/run_job.sh --mode trending --upload --privacy unlisted
# =============================================================================

set -euo pipefail

# Project root = parent of the scheduler/ directory this script lives in.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT"

LOG="$ROOT/data/pipeline.log"
mkdir -p "$ROOT/data"

# Pick a Python interpreter that has the deps installed.
PY="${PYTHON:-python3}"

STAMP="$(date '+%Y-%m-%d %H:%M:%S %Z')"
{
  echo ""
  echo "=============================================================="
  echo "[$STAMP] lord-shorts run starting (args: $*)"
  echo "=============================================================="
} >> "$LOG"

# Forward any extra arguments to the orchestrator.
"$PY" main.py "$@" 2>&1 | tee -a "$LOG"
STATUS=${PIPESTATUS[0]}

{
  echo "[$STAMP] lord-shorts run finished (exit ${STATUS})"
  echo "--------------------------------------------------------------"
} >> "$LOG"

exit "$STATUS"
