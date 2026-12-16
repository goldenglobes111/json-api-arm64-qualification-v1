#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Albums (tRPC)

# List (query — GET)
curl -s "$BASE_URL/api/trpc/json.albums.list?input=%7B%22json%22%3A%7B%7D%7D"

# Filter by userId (query — GET)
curl -s "$BASE_URL/api/trpc/json.albums.list?input=%7B%22json%22%3A%7B%22filters%22%3A%7B%22userId%22%3A%221%22%7D%7D%7D"

# Get by ID (query — GET)
curl -s "$BASE_URL/api/trpc/json.albums.getById?input=%7B%22json%22%3A%7B%22id%22%3A1%7D%7D"

# Create (mutation — POST)
record_id=$(create_record_id '.result.data.json.id' curl -fsS -X POST "$BASE_URL/api/trpc/json.albums.create" \
  -H "Content-Type: application/json" \
  -d '{"json":{"userId":1,"title":"My Album"}}')

# Update (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.albums.update" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"',"data":{"title":"Updated Album"}}}'

# Delete (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.albums.delete" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"'}}'
