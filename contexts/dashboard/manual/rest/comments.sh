#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Comments (REST)

# List (first 3)
curl -s "$BASE_URL/api/comments?_limit=3"

# Filter by postId
curl -s "$BASE_URL/api/comments?postId=1"

# Full-text search
curl -s "$BASE_URL/api/comments?q=laudantium"

# Get by ID
curl -s "$BASE_URL/api/comments/1"

# Create
record_id=$(create_record_id '.id' curl -fsS -X POST "$BASE_URL/api/comments" \
  -H "Content-Type: application/json" \
  -d '{"postId":1,"name":"Test Comment","email":"test@test.com","body":"Comment body."}')

# Update (PUT)
curl -fsS -X PUT "$BASE_URL/api/comments/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"postId":1,"name":"Updated","email":"u@t.com","body":"Updated body."}'

# Partial Update (PATCH)
curl -fsS -X PATCH "$BASE_URL/api/comments/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"name":"Patched Name"}'

# Delete
curl -fsS -o /dev/null -w "HTTP %{http_code}" -X DELETE "$BASE_URL/api/comments/$record_id"
