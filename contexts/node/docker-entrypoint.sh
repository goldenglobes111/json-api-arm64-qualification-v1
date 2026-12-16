#!/bin/sh
#
# Docker entrypoint for JSON API Server
#
# Runs database initialisation and optional demo seed before handing off
# to the main application process.  All configuration is sourced
# from environment variables — no .env files are loaded in Docker
# because NODE_ENV=production skips dotenv entirely.
#
# Behaviour can be controlled via:
#   SKIP_DB_SETUP=true   — skip database setup on container start
#   SEED_DATA_ON_STARTUP=true — opt in to external demo data
#   DEBUG_ENTRYPOINT     — print diagnostic info for troubleshooting
#

set -eu

# ── Logging helpers ──────────────────────────────────────────────
log()  { printf '[Entrypoint] %s\n' "$*"; }
warn() { printf '[Entrypoint] [WARN] %s\n' "$*" >&2; }
die()  { printf '[Entrypoint] [FATAL] %s\n' "$*" >&2; exit 1; }

# ── Diagnostics ──────────────────────────────────────────────────
log "Node.js $(node --version)"

if [ "${DEBUG_ENTRYPOINT:-}" = "true" ]; then
  log "NODE_ENV  = ${NODE_ENV:-<unset>}"
  log "DB_PATH   = ${DB_PATH:-<unset>}"
  log "ADMIN_KEY = $( [ -n "${ADMIN_KEY:-}" ] && echo 'set' || echo 'not set' )"
  log "REDIS_URL = $( [ -n "${REDIS_URL:-}" ] && echo 'set' || echo 'not set' )"
fi

# ── Environment validation ───────────────────────────────────────
if [ -z "${DB_PATH:-}" ]; then
  die "DB_PATH is required but was not set. Define it in the Dockerfile or pass it at runtime."
fi

if [ -z "${ADMIN_KEY:-}" ]; then
  warn "ADMIN_KEY is not set — admin routes will be disabled at runtime."
fi

# ── Database initialisation ──────────────────────────────────────
if [ "${SKIP_DB_SETUP:-}" = "true" ]; then
  log "SKIP_DB_SETUP is set — skipping database setup."
else
  log "Running database setup (migrate + settings)..."
  npm run db:migrate && npm run db:seed-settings || die "Database setup failed."
  case "${SEED_DATA_ON_STARTUP:-false}" in
    true) npm run db:seed || die "Sample data seed failed." ;;
    false) ;;
    *) die "Invalid SEED_DATA_ON_STARTUP value: expected true/false." ;;
  esac

  log "Database setup completed."
fi

# ── Runtime — hand off to CMD ────────────────────────────────────
# The Redis runner handles both child processes and forwards termination.
log "Starting server..."
if [ "${LOCAL_REDIS_ENABLED:-false}" != false ]; then
  exec docker-redis-run.sh "$@"
fi
exec "$@"
