#!/usr/bin/env bash
admin_auth_header() {
  local name=${HEADER_ADMIN_AUTHENTICATION:-Authorization}
  if [[ "${name,,}" == authorization ]]; then printf "%s: Bearer %s" "$name" "$1"; else printf "%s: %s" "$name" "$1"; fi
}
set -e

ADMIN_KEY=your-secret-admin-key
BASE_URL=http://localhost:3000

# List all settings (admin only)
curl -s "$BASE_URL/api/admin/settings" \
  -H "$(admin_auth_header "$ADMIN_KEY")"

# Update a setting
curl -s -X PATCH "$BASE_URL/api/admin/settings/DEFAULT_PAGE_SIZE" \
  -H "$(admin_auth_header "$ADMIN_KEY")" \
  -H "Content-Type: application/json" \
  -d '{"value":20}'

# Reset database (delete all data, re-seed from JSONPlaceholder)
curl -s -X POST "$BASE_URL/api/admin/reset-database" \
  -H "$(admin_auth_header "$ADMIN_KEY")" \
  -H "Content-Type: application/json" \
  -d '{"confirm": true}'
