#!/usr/bin/env bash
set -eu

# Only run mutation examples against disposable, seeded demo data.
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Set DEMO_DATABASE=1 for a disposable demo database." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

# List (first 5)
curl -s "$BASE_URL/api/comments?_limit=5"

# Get by id
curl -s "$BASE_URL/api/comments/1"

# Filter by postId
curl -s "$BASE_URL/api/comments?postId=1"

# Search by email
curl -s "$BASE_URL/api/comments?q=Lew"

# Paginate
curl -s "$BASE_URL/api/comments?_page=1&_limit=3"

# Sort by name desc
curl -s "$BASE_URL/api/comments?_sort=name&_order=desc"

# Create
created=$(curl -fsS -X POST "$BASE_URL/api/comments" \
  -H "Content-Type: application/json" \
  -d '{"postId":1,"name":"test comment","email":"test@example.com","body":"nice post!"}')
record_id=$(printf '%s\n' "$created" | jq -er '.id | select(type == "number" and . > 0 and . == floor)')
printf '%s\n' "$created"

# Update (partial)
curl -fsS -X PATCH "$BASE_URL/api/comments/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"body":"updated body"}'

# Replace (full)
curl -fsS -X PUT "$BASE_URL/api/comments/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"postId":1,"name":"id labore ex et quam laborum","email":"Eliseo@gardner.biz","body":"laudantium enim quasi est quidem magnam voluptate ipsam eos\ntempora quo necessitatibus\ndolor quam autem quasi\nreiciendis et nam sapiente accusantium"}'

# Delete
curl -fsS -X DELETE "$BASE_URL/api/comments/$record_id"
