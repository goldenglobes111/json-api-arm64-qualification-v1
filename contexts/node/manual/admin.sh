#!/usr/bin/env bash
admin_auth_header() {
  local name=${HEADER_ADMIN_AUTHENTICATION:-Authorization}
  if [[ "${name,,}" == authorization ]]; then printf "%s: Bearer %s" "$name" "$1"; else printf "%s: %s" "$name" "$1"; fi
}
set -eu
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Use only a disposable demo database (DEMO_DATABASE=1)." >&2; exit 1; }
: "${ADMIN_KEY:?Set the disposable demo ADMIN_KEY first.}"
BASE_URL=${BASE_URL:-http://localhost:3000}

# List all settings (admin only)
curl -fsS "$BASE_URL/api/admin/settings" \
  -H "$(admin_auth_header "$ADMIN_KEY")"

# Update a setting
curl -fsS -X PATCH "$BASE_URL/api/admin/settings/DEFAULT_PAGE_SIZE" \
  -H "$(admin_auth_header "$ADMIN_KEY")" \
  -H "Content-Type: application/json" \
  -d '{"value":20}'

if [ "${RESET_DEMO_DATABASE:-}" = 1 ]; then
  # Reset database (delete all data, re-seed from JSONPlaceholder)
  curl -fsS -X POST "$BASE_URL/api/admin/reset-database" \
    -H "$(admin_auth_header "$ADMIN_KEY")" \
    -H "Content-Type: application/json" \
    -d '{"confirm": true}'
fi
