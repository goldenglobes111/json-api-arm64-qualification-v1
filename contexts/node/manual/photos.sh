#!/usr/bin/env bash
set -eu

# Only run mutation examples against disposable, seeded demo data.
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Set DEMO_DATABASE=1 for a disposable demo database." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

# List (first 5)
curl -s "$BASE_URL/api/photos?_limit=5"

# Get by id
curl -s "$BASE_URL/api/photos/1"

# Filter by albumId
curl -s "$BASE_URL/api/photos?albumId=1"

# Search by title
curl -s "$BASE_URL/api/photos?q=accusamus"

# Paginate
curl -s "$BASE_URL/api/photos?_page=2&_limit=3"

# Sort by title desc
curl -s "$BASE_URL/api/photos?_sort=title&_order=desc"

# Create
created=$(curl -fsS -X POST "$BASE_URL/api/photos" \
  -H "Content-Type: application/json" \
  -d '{"albumId":1,"title":"new photo","url":"https://example.com/photo.jpg","thumbnailUrl":"https://example.com/thumb.jpg"}')
record_id=$(printf '%s\n' "$created" | jq -er '.id | select(type == "number" and . > 0 and . == floor)')
printf '%s\n' "$created"

# Update (partial)
curl -fsS -X PATCH "$BASE_URL/api/photos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"title":"updated photo title"}'

# Replace (full)
curl -fsS -X PUT "$BASE_URL/api/photos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"albumId":1,"title":"accusamus beatae ad facilis cum similique qui sunt","url":"https://via.placeholder.com/600/92c952","thumbnailUrl":"https://via.placeholder.com/150/92c952"}'

# Delete
curl -fsS -X DELETE "$BASE_URL/api/photos/$record_id"
