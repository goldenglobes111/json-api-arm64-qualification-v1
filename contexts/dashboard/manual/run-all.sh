#!/usr/bin/env bash
# Run all manual tests
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/demo-common.sh"
cd "$SCRIPT_DIR"
OUTPUT_DIR="$SCRIPT_DIR/output"
mkdir -p "$OUTPUT_DIR"
LOG_FILE="$OUTPUT_DIR/run-$(date +%Y%m%d-%H%M%S).log"

echo "=== REST endpoints ===" | tee "$LOG_FILE"
for f in rest/*.sh; do
  [ "$(basename "$f")" != admin.sh ] || continue
  echo "--- $f ---" | tee -a "$LOG_FILE"
  BASE_URL=$BASE_URL bash "$f" 2>&1 | tee -a "$LOG_FILE"
done

echo "" | tee -a "$LOG_FILE"
echo "=== tRPC endpoints ===" | tee -a "$LOG_FILE"
for f in trpc/*.sh; do
  [ "$(basename "$f")" != admin.sh ] || continue
  echo "--- $f ---" | tee -a "$LOG_FILE"
  BASE_URL=$BASE_URL bash "$f" 2>&1 | tee -a "$LOG_FILE"
done

echo "" | tee -a "$LOG_FILE"
echo "Output logged to: $LOG_FILE" | tee -a "$LOG_FILE"
