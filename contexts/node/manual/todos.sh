#!/usr/bin/env bash
set -eu

# Only run mutation examples against disposable, seeded demo data.
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Set DEMO_DATABASE=1 for a disposable demo database." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

# List (first 5)
curl -s "$BASE_URL/api/todos?_limit=5"

# Get by id
curl -s "$BASE_URL/api/todos/1"

# Filter by userId + completed
curl -s "$BASE_URL/api/todos?userId=1&completed=true"

# Search by title
curl -s "$BASE_URL/api/todos?q=delectus"

# Paginate: page 2, limit 3
curl -s "$BASE_URL/api/todos?_page=2&_limit=3"

# Sort by title desc
curl -s "$BASE_URL/api/todos?_sort=title&_order=desc"

# Create
created=$(curl -fsS -X POST "$BASE_URL/api/todos" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"learn curl","completed":false}')
record_id=$(printf '%s\n' "$created" | jq -er '.id | select(type == "number" and . > 0 and . == floor)')
printf '%s\n' "$created"

# Update (partial)
curl -fsS -X PATCH "$BASE_URL/api/todos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"completed":true}'

# Replace (full)
curl -fsS -X PUT "$BASE_URL/api/todos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"delectus aut autem","completed":false}'

# Delete the todo we just created
curl -fsS -X DELETE "$BASE_URL/api/todos/$record_id"
