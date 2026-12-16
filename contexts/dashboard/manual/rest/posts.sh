#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Posts (REST)

# List (first 3)
curl -s "$BASE_URL/api/posts?_limit=3"

# List with pagination
curl -s "$BASE_URL/api/posts?_page=1&_limit=5"

# Filter by userId
curl -s "$BASE_URL/api/posts?userId=1"

# Full-text search
curl -s "$BASE_URL/api/posts?q=rerum"

# Sort by title ASC
curl -s "$BASE_URL/api/posts?_sort=title&_order=asc&_limit=5"

# Get by ID
curl -s "$BASE_URL/api/posts/1"

# Create
record_id=$(create_record_id '.id' curl -fsS -X POST "$BASE_URL/api/posts" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"My New Post","body":"This is the body."}')

# Update (PUT)
curl -fsS -X PUT "$BASE_URL/api/posts/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"Updated Title","body":"Updated body."}'

# Partial Update (PATCH)
curl -fsS -X PATCH "$BASE_URL/api/posts/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"title":"Patched Title Only"}'

# Delete
curl -fsS -o /dev/null -w "HTTP %{http_code}" -X DELETE "$BASE_URL/api/posts/$record_id"
