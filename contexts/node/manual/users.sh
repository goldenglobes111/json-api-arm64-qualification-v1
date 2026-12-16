#!/usr/bin/env bash
set -eu

# Only run mutation examples against disposable, seeded demo data.
[ "${DEMO_DATABASE:-}" = 1 ] || { echo "Set DEMO_DATABASE=1 for a disposable demo database." >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }
BASE_URL=${BASE_URL:-http://localhost:3000}

# List (first 5)
curl -s "$BASE_URL/api/users?_limit=5"

# Get by id
curl -s "$BASE_URL/api/users/1"

# Filter by username
curl -s "$BASE_URL/api/users?username=Bret"

# Search
curl -s "$BASE_URL/api/users?q=Leanne"

# Paginate
curl -s "$BASE_URL/api/users?_page=1&_limit=3"

# Sort by name desc
curl -s "$BASE_URL/api/users?_sort=name&_order=desc"

# Create
created=$(curl -fsS -X POST "$BASE_URL/api/users" \
  -H "Content-Type: application/json" \
  -d '{"name":"Test User","username":"testuser","email":"test@example.com"}')
record_id=$(printf '%s\n' "$created" | jq -er '.id | select(type == "number" and . > 0 and . == floor)')
printf '%s\n' "$created"

# Update (partial)
curl -fsS -X PATCH "$BASE_URL/api/users/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"email":"new@example.com"}'

# Replace (full)
curl -fsS -X PUT "$BASE_URL/api/users/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"name":"Updated Test User","username":"testuser-updated","email":"updated@example.com","phone":"1-770-736-8031 x56442","website":"hildegard.org"}'

# Delete
curl -fsS -X DELETE "$BASE_URL/api/users/$record_id"

# Nested: user's posts
curl -s "$BASE_URL/api/users/1/posts"

# Nested: user's albums
curl -s "$BASE_URL/api/users/1/albums"

# Nested: user's todos
curl -s "$BASE_URL/api/users/1/todos"
