#!/usr/bin/env bash
# Shared guard for disposable demo mutation scripts.
set -eu
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Use only disposable demo data (DEMO_DATABASE=1)." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

create_record_id() {
  local selector=$1 response
  shift
  response=$("$@") || return
  printf '%s\n' "$response" >&2
  printf '%s\n' "$response" | jq -er "$selector | select(type == \"number\" and . > 0 and . == floor)"
}
