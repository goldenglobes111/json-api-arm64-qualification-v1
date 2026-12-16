#!/usr/bin/env bash
admin_auth_header() {
  local name=${HEADER_ADMIN_AUTHENTICATION:-X-Dashboard-Session}
  if [[ "${name,,}" == authorization ]]; then printf "%s: Bearer %s" "$name" "$1"; else printf "%s: %s" "$name" "$1"; fi
}
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Admin (REST)

: "${ADMIN_PASSWORD:?Set the disposable demo ADMIN_PASSWORD first.}"
ADMIN_USERNAME=${ADMIN_USERNAME:-admin}
# Login without printing the session token.
login_body=$(jq -nc --arg username "$ADMIN_USERNAME" --arg password "$ADMIN_PASSWORD" '{username:$username,password:$password}')
login_response=$(curl -fsS -X POST "$BASE_URL/api/admin/auth/login" \
  -H "Content-Type: application/json" -d "$login_body")
TOKEN=$(printf '%s\n' "$login_response" | jq -er 'select(.ok == true) | .token | select(type == "string" and length > 0)')

# Settings list (public - no auth)
curl -fsS "$BASE_URL/api/admin/settings"

# Settings list (admin - all)
curl -fsS "$BASE_URL/api/admin/settings" \
  -H "$(admin_auth_header "$TOKEN")"

# Get setting by key

# Update setting
curl -fsS -X PUT "$BASE_URL/api/admin/settings/DEBUG_SQL" \
  -H "Content-Type: application/json" \
  -H "$(admin_auth_header "$TOKEN")" \
  -d '{"value":"true"}'

# Reset setting
curl -fsS -X POST "$BASE_URL/api/admin/settings/reset/DEBUG_SQL" \
  -H "$(admin_auth_header "$TOKEN")"

if [ "${SEED_DEMO_DATABASE:-}" = 1 ]; then
  # Seed data
  curl -fsS -X POST "$BASE_URL/api/admin/data/seed" \
    -H "$(admin_auth_header "$TOKEN")"
fi

if [ "${RESET_DEMO_DATABASE:-}" = 1 ]; then
  # Reset database
  curl -fsS -X POST "$BASE_URL/api/admin/data/reset" \
    -H "$(admin_auth_header "$TOKEN")"
fi
