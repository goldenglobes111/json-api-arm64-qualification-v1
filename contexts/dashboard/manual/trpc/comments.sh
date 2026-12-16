#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/../demo-common.sh"
# Comments (tRPC)

# List (query — GET)
curl -s "$BASE_URL/api/trpc/json.comments.list?input=%7B%22json%22%3A%7B%7D%7D"

# Filter by postId (query — GET)
curl -s "$BASE_URL/api/trpc/json.comments.list?input=%7B%22json%22%3A%7B%22filters%22%3A%7B%22postId%22%3A%221%22%7D%7D%7D"

# Full-text search (query — GET)
curl -s "$BASE_URL/api/trpc/json.comments.list?input=%7B%22json%22%3A%7B%22q%22%3A%22laudantium%22%7D%7D"

# Get by ID (query — GET)
curl -s "$BASE_URL/api/trpc/json.comments.getById?input=%7B%22json%22%3A%7B%22id%22%3A1%7D%7D"

# Create (mutation — POST)
record_id=$(create_record_id '.result.data.json.id' curl -fsS -X POST "$BASE_URL/api/trpc/json.comments.create" \
  -H "Content-Type: application/json" \
  -d '{"json":{"postId":1,"name":"Test Comment","email":"test@test.com","body":"Comment body."}}')

# Update (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.comments.update" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"',"data":{"name":"Updated Name"}}}'

# Delete (mutation — POST)
curl -fsS -X POST "$BASE_URL/api/trpc/json.comments.delete" \
  -H "Content-Type: application/json" \
  -d '{"json":{"id":'"$record_id"'}}'
