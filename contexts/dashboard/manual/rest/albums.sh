#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Albums (REST)

# List (first 3)
curl -s "$BASE_URL/api/albums?_limit=3"

# Filter by userId
curl -s "$BASE_URL/api/albums?userId=1"

# Get by ID
curl -s "$BASE_URL/api/albums/1"

# Create
record_id=$(create_record_id '.id' curl -fsS -X POST "$BASE_URL/api/albums" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"My Album"}')

# Update (PUT)
curl -fsS -X PUT "$BASE_URL/api/albums/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"userId":1,"title":"Updated Album"}'

# Partial Update (PATCH)
curl -fsS -X PATCH "$BASE_URL/api/albums/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"title":"Patched Album"}'

# Delete
curl -fsS -o /dev/null -w "HTTP %{http_code}" -X DELETE "$BASE_URL/api/albums/$record_id"
