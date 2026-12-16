#!/usr/bin/env bash
admin_auth_header() {
  local name=${HEADER_ADMIN_AUTHENTICATION:-X-Dashboard-Session}
  if [[ "${name,,}" == authorization ]]; then printf "%s: Bearer %s" "$name" "$1"; else printf "%s: %s" "$name" "$1"; fi
}
# Run against a dedicated, freshly started local test instance only.
set -euo pipefail
BASE_URL=${BASE_URL:-http://127.0.0.1:3000}
BASE_URL=${BASE_URL%/}
MAX_REQUESTS=${MAX_REQUESTS:-6}
EXPECTED_STORE=${EXPECTED_STORE:-memory}
MODE=${MODE:-enforce}
METHOD=${METHOD:-GET}
WAIT_FOR_RECOVERY=${WAIT_FOR_RECOVERY:-false}
HEALTH_PATH=/api/health
fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
[[ "$BASE_URL" =~ ^http://(127\.0\.0\.1|localhost):[0-9]+$ ]] || fail 'Use an isolated loopback HTTP instance.'
[[ "$MAX_REQUESTS" =~ ^([1-9]|1[0-9]|20)$ ]] || fail 'MAX_REQUESTS must be 1..20.'
[[ "$EXPECTED_STORE" == memory || "$EXPECTED_STORE" == redis ]] || fail 'Invalid EXPECTED_STORE.'
[[ "$MODE" == enforce || "$MODE" == disabled || "$MODE" == method || "$MODE" == runtime ]] || fail 'Invalid MODE.'
[[ "$WAIT_FOR_RECOVERY" == true || "$WAIT_FOR_RECOVERY" == false ]] || fail 'Invalid WAIT_FOR_RECOVERY.'
command -v curl >/dev/null && command -v jq >/dev/null || fail 'curl and jq are required.'
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
request() {
  local method=$1 path=$2
  local -a args=()
  if [[ "$method" == HEAD ]]; then args+=(--head); else args+=(-X "$method"); fi
  status=$(curl --noproxy '*' --silent --show-error --max-time 10 "${args[@]}" -D "$tmp/headers" -o "$tmp/body" -w '%{http_code}' "$BASE_URL$path") || fail "HTTP transport failed: $method $path"
}
header() { awk -v key="$1" 'tolower($1)==tolower(key ":"){sub(/^[^:]+:[[:space:]]*/,"");sub(/\r$/,"");print;exit}' "$tmp/headers"; }
expect() { [[ "$1" == "$2" ]] || fail "$3: expected $2, got $1"; }
positive() { [[ "$1" =~ ^[1-9][0-9]*$ ]] || fail "$2 must be positive, got $1"; }
check_headers() {
  local limit=$1 remaining=$2 reset
  expect "$(header X-RateLimit-Limit)" "$limit" limit
  expect "$(header X-RateLimit-Remaining)" "$remaining" remaining
  expect "$(header X-RateLimit-Store)" "$EXPECTED_STORE" store
  reset=$(header X-RateLimit-Reset)
  positive "$reset" reset
  (( reset > $(date +%s) )) || fail 'Reset timestamp is not in the future.'
}
check_health() {
  request GET "$HEALTH_PATH"
  expect "$status" 200 health
  expect "$(header X-RateLimit-Limit)" "" 'health exemption'
}
check_health
# Runtime updates are tested on a fresh instance started with rate limiting disabled.
if [[ "$MODE" == runtime ]]; then
  request GET /api/posts
  expect "$status" 200 'initial disabled request'
  expect "$(header X-RateLimit-Limit)" "" 'initial disabled limiter'
  : "${ADMIN_PASSWORD:?Set the isolated instance admin password}"
  login=$(jq -nc --arg u "${ADMIN_USERNAME:-admin}" --arg p "$ADMIN_PASSWORD" '{username:$u,password:$p}')
  token=$(curl --noproxy '*' --silent --show-error --fail --max-time 10 -H 'Content-Type: application/json' -d "$login" "$BASE_URL/api/admin/auth/login" | jq -er '.token')
  update_method=PUT
  max_key=RATE_LIMIT_MAX_REQUESTS
  update_setting() {
    local key=$1 value=$2 payload
    payload=$(jq -nc --arg v "$value" '{value:$v}')
    status=$(curl --noproxy '*' --silent --show-error --max-time 10 -X "$update_method" -H "$(admin_auth_header "$token")" -H 'Content-Type: application/json' -d "$payload" -o "$tmp/body" -w '%{http_code}' "$BASE_URL/api/admin/settings/$key") || fail 'Setting update transport failed'
    expect "$status" 200 "update $key"
  }
  update_setting "$max_key" "$MAX_REQUESTS"
  update_setting RATE_LIMIT_ENABLED true
  sleep 11 # Allow the server's settings cache to expire.
  echo 'Checking updated limiter without restarting the server'
fi
if [[ "$MODE" == disabled ]]; then
  for ((i=1;i<=MAX_REQUESTS+2;i++)); do
    request GET /api/posts
    expect "$status" 200 "disabled request $i"
    expect "$(header X-RateLimit-Limit)" "" 'disabled limiter header'
  done
  echo 'PASS: disabled limiter'
  exit 0
fi
if [[ "$MODE" == method ]]; then
  case "$METHOD" in GET|HEAD) cost=1;; POST|PUT|PATCH) cost=2;; DELETE) cost=3;; *) fail 'Unsupported METHOD';; esac
  limit=$((MAX_REQUESTS/cost))
  (( limit > 0 )) || limit=1
  # Unknown route: inspect method-specific headers without modifying data.
  request "$METHOD" /api/rate-limit-probe-not-found
  [[ "$status" == 404 || "$status" == 405 || "$status" == 400 ]] || fail "Unexpected probe status $status"
  check_headers "$limit" "$((limit-1))"
  printf 'PASS: %s method limit=%s\n' "$METHOD" "$limit"
  exit 0
fi
for ((i=1;i<=MAX_REQUESTS;i++)); do
  request GET /api/posts
  expect "$status" 200 "request $i"
  check_headers "$MAX_REQUESTS" "$((MAX_REQUESTS-i))"
  printf 'Request %02d HTTP %s remaining=%s store=%s\n' "$i" "$status" "$(header X-RateLimit-Remaining)" "$EXPECTED_STORE"
done
for i in 1 2; do
  request GET /api/posts
  expect "$status" 429 "blocked request $i"
  check_headers "$MAX_REQUESTS" 0
  retry=$(header Retry-After)
  positive "$retry" Retry-After
  (( retry <= 3600 )) || fail 'Unexpected Retry-After duration'
  expect "$(jq -er '.retryAfter' "$tmp/body")" "$retry" 'JSON retryAfter'
  printf 'Blocked %d HTTP %s Retry-After=%ss\n' "$i" "$status" "$retry"
done
check_health
if [[ "$WAIT_FOR_RECOVERY" == true ]]; then
  # Wait the server-advertised remaining block duration, not just the window.
  sleep "$((retry+1))"
  request GET /api/posts
  expect "$status" 200 recovery
  check_headers "$MAX_REQUESTS" "$((MAX_REQUESTS-1))"
  echo 'PASS: post-block recovery'
else
  echo 'SKIP: post-block recovery (set WAIT_FOR_RECOVERY=true)'
fi
printf 'PASS: rate limit enforcement (%s) and health exemption\n' "$EXPECTED_STORE"
