#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Photos (tRPC)

# List (query — GET)
curl -s "$BASE_URL/api/trpc/json.photos.list?input=%7B%22json%22%3A%7B%7D%7D"

# Filter by albumId (query — GET)
curl -s "$BASE_URL/api/trpc/json.photos.list?input=%7B%22json%22%3A%7B%22filters%22%3A%7B%22albumId%22%3A%221%22%7D%7D%7D"

# Get by ID (query — GET)
curl -s "$BASE_URL/api/trpc/json.photos.getById?input=%7B%22json%22%3A%7B%22id%22%3A1%7D%7D"

# Create (mutation — POST)
record_id=$(create_record_id '.result.data.json.id' curl -fsS -X POST "$BASE_URL/api/trpc/json.photos.create" \
  -H "Content-Type: application/json" \
  -d '{"json":{"albumId":1,"title":"My Photo","url":"https://example.com/photo.jpg","thumbnailUrl":"https://example.com/thumb.jpg"}}')

# Update (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.photos.update" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"',"data":{"title":"Updated Title"}}}'

# Delete (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.photos.delete" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"'}}'
