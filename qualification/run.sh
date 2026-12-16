#!/usr/bin/env bash
set -euo pipefail
name="${1:?target required}"
case "$name" in node|python|dashboard) ;; *) exit 2;; esac
cd "$(dirname "$0")/.."
root="$PWD"
ctx="$root/contexts/$name"
test "$(uname -m)" = aarch64
(cd "$ctx" && sha256sum -c "$root/manifests/$name.sha256" >/tmp/source-check)
expected=$(wc -l < "$root/manifests/$name.sha256")
test "$(find "$ctx" -type f | wc -l)" = "$expected"
echo EXACT_SOURCE_CONTEXT_PASS "$name" "$expected"
df -h /
image="json-api-arm64-local:$name"
container="json-api-arm64-$name"
cleanup(){
  rc=$?
  trap - EXIT
  if docker inspect "$container" >/dev/null 2>&1; then
    if [ "$rc" -ne 0 ]; then docker logs --tail 100 "$container" || true; fi
    docker rm -f -v "$container" >/dev/null
  fi
  docker image rm "$image" >/dev/null 2>&1 || true
  echo DISPOSABLE_CONTAINER_CLEANED "$name"
  exit "$rc"
}
trap cleanup EXIT
docker build --platform linux/arm64 --progress=plain -t "$image" "$ctx"
test "$(docker image inspect "$image" --format '{{.Architecture}}')" = arm64
docker image inspect "$image" --format 'ARM64_IMAGE {{.Id}} {{.Architecture}} user={{.Config.User}}'
echo ARM64_BUILD_PASS "$name"
port=7860
args=(--network none --name "$container" -e SEED_DATA_ON_STARTUP=false -e RATE_LIMIT_ENABLED=true -e LOCAL_REDIS_ENABLED=true)
if [ "$name" = python ]; then port=3000; fi
if [ "$name" = dashboard ]; then
  args+=(-e REDIS_ENABLED=true -e CORS_ORIGINS=http://localhost:7860 -e APP_SECRET="$(openssl rand -hex 32)" -e ADMIN_PASSWORD="$(openssl rand -hex 24)")
fi
docker run -d "${args[@]}" "$image" >/dev/null
test "$(docker inspect "$container" --format '{{.HostConfig.NetworkMode}}')" = none
uid=$(docker exec "$container" id -u)
test "$uid" != 0
echo NONROOT_NETWORK_NONE_PASS "$uid"
request(){
  if [ "$name" = python ]; then
    docker exec -i "$container" python - "$1" "$port" < "$root/qualification/request.py"
  else
    docker exec -i "$container" node --input-type=module - "$1" "$port" < "$root/qualification/request.mjs"
  fi
}
counter_key=rl:127.0.0.1
check_counter(){
  test "$(docker exec "$container" redis-cli ping)" = PONG
  count=$(docker exec "$container" redis-cli --raw GET "$counter_key")
  ttl=$(docker exec "$container" redis-cli TTL "$counter_key")
  test "$count" = 2
  test "$ttl" -gt 0 && test "$ttl" -le 60 || return 1
  echo REAL_LIMITER_KEY_TTL_PASS "$name" "$1" count="$count" ttl="$ttl"
}
request create
check_counter create
test "$(docker exec "$container" redis-cli SET arm64:qualification:ephemeral 1)" = OK
echo REAL_REDIS_PING_AND_COUNTER_PASS
docker stop -t 15 "$container" >/dev/null
test "$(docker inspect "$container" --format '{{.State.OOMKilled}}')" = false
exitcode=$(docker inspect "$container" --format '{{.State.ExitCode}}')
case "$exitcode" in 0|143) ;; *) exit 1;; esac
docker start "$container" >/dev/null
ready=false
for ((i=0;i<45;i++)); do
  if [ "$(docker exec "$container" redis-cli ping 2>/dev/null || true)" = PONG ]; then
    ready=true
    break
  fi
  sleep 1
done
test "$ready" = true
test "$(docker exec "$container" redis-cli EXISTS "$counter_key" arm64:qualification:ephemeral)" = 0
echo REAL_LIMITER_COUNTER_RESET_PASS "$name"
request read
check_counter read
echo RESTART_DB_PERSISTENCE_AND_EPHEMERAL_REDIS_PASS
docker stop -t 15 "$container" >/dev/null
test "$(docker inspect "$container" --format '{{.State.OOMKilled}}')" = false
exitcode=$(docker inspect "$container" --format '{{.State.ExitCode}}')
case "$exitcode" in 0|143) ;; *) exit 1;; esac
echo GRACEFUL_STOP_PASS "$exitcode"
echo ARM64_TARGET_QUALIFICATION_PASS "$name"
