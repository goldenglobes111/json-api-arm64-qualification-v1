#!/bin/sh
# Start a private Redis process for a standalone container, unless an
# externally managed Redis connection was supplied.
set -eu

case "${LOCAL_REDIS_ENABLED:-true}" in
  false) exec "$@" ;;
  true) ;;
  *) echo "LOCAL_REDIS_ENABLED must be true or false" >&2; exit 2 ;;
esac
case "${REDIS_HOST:-127.0.0.1}" in
  localhost|127.0.0.1|::1) ;;
  *) exec "$@" ;;
esac
if [ -n "${REDIS_URL:-}" ] || [ -n "${REDIS_PASSWORD:-}" ]; then
  exec "$@"
fi

port="${REDIS_PORT:-6379}"
redis_pid=
app_pid=
cleanup() {
  trap - EXIT TERM INT
  if [ -n "$app_pid" ]; then
    kill -TERM "$app_pid" 2>/dev/null || true
    wait "$app_pid" 2>/dev/null || true
  fi
  if [ -n "$redis_pid" ]; then
    kill -TERM "$redis_pid" 2>/dev/null || true
    wait "$redis_pid" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

redis-server --bind 127.0.0.1 -::1 --port "$port" --protected-mode yes \
  --save "" --appendonly no --daemonize no --dir /tmp &
redis_pid=$!
ready=false
for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if ! kill -0 "$redis_pid" 2>/dev/null; then
    echo "Local Redis exited during startup" >&2
    exit 1
  fi
  if [ "$(timeout 1 redis-cli -h 127.0.0.1 -p "$port" ping 2>/dev/null || true)" = PONG ]; then
    ready=true
    break
  fi
  sleep 1
done
if [ "$ready" != true ]; then
  echo "Local Redis readiness check failed" >&2
  exit 1
fi
echo "Local Redis ready"
"$@" &
app_pid=$!
status=0
wait "$app_pid" || status=$?
app_pid=
exit "$status"
