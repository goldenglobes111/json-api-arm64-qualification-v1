#!/usr/bin/env bash
admin_auth_header() {
  local name=${HEADER_ADMIN_AUTHENTICATION:-X-Dashboard-Session}
  if [[ "${name,,}" == authorization ]]; then printf "%s: Bearer %s" "$name" "$1"; else printf "%s: %s" "$name" "$1"; fi
}
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Admin (tRPC)

: "${ADMIN_PASSWORD:?Set the disposable demo ADMIN_PASSWORD first.}"
ADMIN_USERNAME=${ADMIN_USERNAME:-admin}
# Login without printing the session token.
login_body=$(jq -nc --arg username "$ADMIN_USERNAME" --arg password "$ADMIN_PASSWORD" '{json:{username:$username,password:$password}}')
login_response=$(curl -fsS -X POST "$BASE_URL/api/trpc/admin.auth.login" \
  -H "Content-Type: application/json" -d "$login_body")
TOKEN=$(printf '%s\n' "$login_response" | jq -er '.result.data.json | select(.ok == true) | .token | select(type == "string" and length > 0)')

# Settings list (query — GET, public, no auth needed)
curl -fsS "$BASE_URL/api/trpc/admin.settings.list"

# Settings list (query — GET, admin, all settings)
curl -fsS "$BASE_URL/api/trpc/admin.settings.list" \
  -H "$(admin_auth_header "$TOKEN")"

# Get setting by key (query — GET)
curl -fsS "$BASE_URL/api/trpc/admin.settings.getByKey?input=%7B%22json%22%3A%7B%22key%22%3A%22DEBUG_SQL%22%7D%7D" \
  -H "$(admin_auth_header "$TOKEN")"

# Update setting (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/admin.settings.update" \
  -H "Content-Type: application/json" \
  -H "$(admin_auth_header "$TOKEN")" \
  -d '{"json":{"key":"DEBUG_SQL","value":"true"}}'

# Reset setting (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/admin.settings.reset" \
  -H "Content-Type: application/json" \
  -H "$(admin_auth_header "$TOKEN")" \
  -d '{"json":{"key":"DEBUG_SQL"}}'

if [ "${SEED_DEMO_DATABASE:-}" = 1 ]; then
  # Seed data (mutation — POST)
  curl -fsS -X POST "$BASE_URL/api/trpc/admin.data.seed" \
    -H "Content-Type: application/json" \
    -H "$(admin_auth_header "$TOKEN")" \
    -d '{"json":{}}'
fi

if [ "${RESET_DEMO_DATABASE:-}" = 1 ]; then
  # Reset database (mutation — POST)
  curl -fsS -X POST "$BASE_URL/api/trpc/admin.data.resetDatabase" \
    -H "Content-Type: application/json" \
    -H "$(admin_auth_header "$TOKEN")" \
    -d '{"json":{}}'
fi
