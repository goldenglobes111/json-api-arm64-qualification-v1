#!/bin/sh
set -e

# Export all .env vars to shell so child processes inherit them
set -a
if [ -f .env ]; then
  . ./.env
fi
# Set defaults for any missing required values
DATABASE_URL="${DATABASE_URL:-file:./data/local.db}"
APP_SECRET="${APP_SECRET:?ERROR: APP_SECRET must be set}"
ADMIN_USERNAME="${ADMIN_USERNAME:-admin}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:?ERROR: ADMIN_PASSWORD must be set}"
set +a

mkdir -p /app/data

if [ "${SKIP_SEED:-false}" != "true" ]; then
  echo "Running database preparation..."
  node dist/db/prepare.js
  echo "Database preparation complete."
fi

if [ "${LOCAL_REDIS_ENABLED:-false}" != false ] && [ "${REDIS_ENABLED:-true}" != false ]; then
  exec docker-redis-run.sh "$@"
fi
exec "$@"
