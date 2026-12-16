#!/usr/bin/env bash
set -eu

# Only run mutation examples against disposable, seeded demo data.
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Set DEMO_DATABASE=1 for a disposable demo database." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

# List (first 5)
curl -s "$BASE_URL/api/albums?_limit=5"

# Get by id
curl -s "$BASE_URL/api/albums/1"

# Filter by userId
curl -s "$BASE_URL/api/albums?userId=1"

# Search by title
curl -s "$BASE_URL/api/albums?q=quidem"

# Paginate
curl -s "$BASE_URL/api/albums?_page=1&_limit=3"

# Sort by title desc
curl -s "$BASE_URL/api/albums?_sort=title&_order=desc"

# Create
created=$(curl -fsS -X POST "$BASE_URL/api/albums" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"new album"}')
record_id=$(printf '%s\n' "$created" | jq -er '.id | select(type == "number" and . > 0 and . == floor)')
printf '%s\n' "$created"

# Update (partial)
curl -fsS -X PATCH "$BASE_URL/api/albums/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"title":"updated album title"}'

# Replace (full)
curl -fsS -X PUT "$BASE_URL/api/albums/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"quidem molestiae enim"}'

# Delete the album we just created (no photos → safe to delete)
curl -fsS -X DELETE "$BASE_URL/api/albums/$record_id"

# Nested: album's photos
curl -s "$BASE_URL/api/albums/1/photos"
