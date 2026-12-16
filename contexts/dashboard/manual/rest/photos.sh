#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Photos (REST)

# List (first 3)
curl -s "$BASE_URL/api/photos?_limit=3"

# Filter by albumId
curl -s "$BASE_URL/api/photos?albumId=1"

# Get by ID
curl -s "$BASE_URL/api/photos/1"

# Create
record_id=$(create_record_id '.id' curl -fsS -X POST "$BASE_URL/api/photos" \
  -H "Content-Type: application/json" \
  -d '{"albumId":1,"title":"My Photo","url":"https://example.com/photo.jpg","thumbnailUrl":"https://example.com/thumb.jpg"}')

# Update (PUT)
curl -fsS -X PUT "$BASE_URL/api/photos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"albumId":1,"title":"Updated","url":"https://ex.com/p.jpg","thumbnailUrl":"https://ex.com/t.jpg"}'

# Partial Update (PATCH)
curl -fsS -X PATCH "$BASE_URL/api/photos/$record_id" \
  -H "Content-Type: application/json" \
  -d '{"title":"Patched Title"}'

# Delete
curl -fsS -o /dev/null -w "HTTP %{http_code}" -X DELETE "$BASE_URL/api/photos/$record_id"
