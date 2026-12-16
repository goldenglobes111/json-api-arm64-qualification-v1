#!/usr/bin/env bash
set -eu

# Use daemon-assigned resource IDs and an invocation-specific network.
RUN_ID="$(date +%s)-$$-$RANDOM"
IMAGE="${1:-python-json-api-server:smoke}"
CONTAINER_ID=""
VOLUME_NAME=""
NETWORK_ID=""

cleanup() {
  if [ -n "$CONTAINER_ID" ]; then
    docker rm --force --volumes "$CONTAINER_ID" >/dev/null 2>&1 || true
  fi
  if [ -n "$VOLUME_NAME" ]; then
    docker volume rm "$VOLUME_NAME" >/dev/null 2>&1 || true
  fi
  if [ -n "$NETWORK_ID" ]; then
    docker network rm "$NETWORK_ID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Building image $IMAGE..."
IMAGE_ID=$(docker build --quiet -t "$IMAGE" .)

NETWORK_ID=$(docker network create "python-json-api-server-smoke-net-$RUN_ID")
VOLUME_NAME=$(docker volume create)

echo "Starting container..."
CONTAINER_ID=$(docker create \
  --network "$NETWORK_ID" \
  -e ADMIN_KEY=smoke-test-admin-key \
  -e DB_PATH=/app/storage/data.db \
  -v "$VOLUME_NAME:/app/storage" \
  "$IMAGE_ID")
docker start "$CONTAINER_ID" >/dev/null

DEADLINE=$(( $(date +%s) + 30 ))
HEALTHY=false

while [ "$(date +%s)" -lt "$DEADLINE" ]; do
  if docker exec "$CONTAINER_ID" sh -c "
    python -c 'import urllib.request, json; resp = urllib.request.urlopen(\"http://localhost:3000/health\"); data = json.loads(resp.read()); exit(0 if data.get(\"status\") == \"ok\" else 1)'
  " >/dev/null 2>&1; then
    HEALTHY=true
    break
  fi
  sleep 1
done

if [ "$HEALTHY" != true ]; then
  echo "FAIL: Container never became healthy within 30 seconds."
  docker logs "$CONTAINER_ID"
  exit 1
fi

echo "Container is healthy."
