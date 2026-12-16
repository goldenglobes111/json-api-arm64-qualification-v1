import urllib.request, json, time, sys
phase, port = sys.argv[1:]
base = "http://127.0.0.1:" + port
for _ in range(45):
    try:
        with urllib.request.urlopen(base+"/api/health", timeout=2) as res:
            if res.status == 200 and json.load(res)["redis"] == "connected":
                break
    except Exception:
        pass
    time.sleep(1)
else:
    raise RuntimeError("Redis health not ready")
name = "ARM64 qualification"
url = base + ("/api/users" if phase=="create" else "/api/users/1")
req = urllib.request.Request(url, data=json.dumps({"name":name,"username":"arm64-test","email":"arm64@example.test"}).encode(),headers={"Content-Type":"application/json"},method="POST") if phase=="create" else urllib.request.Request(url)
with urllib.request.urlopen(req, timeout=5) as res:
    data=json.load(res)
    assert res.status==(201 if phase=="create" else 200)
    assert data["id"]==1 and data["name"]==name
    assert res.headers["X-RateLimit-Store"]=="redis"
    limit=int(res.headers["X-RateLimit-Limit"])
    remaining=int(res.headers["X-RateLimit-Remaining"])
    status=res.status
with urllib.request.urlopen(base+"/api/users/1",timeout=5) as res:
    assert res.status==200 and res.headers["X-RateLimit-Store"]=="redis"
    next_limit=int(res.headers["X-RateLimit-Limit"])
    next_remaining=int(res.headers["X-RateLimit-Remaining"])
    first_count, next_count = limit-remaining, next_limit-next_remaining
    assert limit==(50 if phase=="create" else 100) and next_limit==100, (phase,limit,next_limit)
    assert first_count==1 and next_count==first_count+1, (phase,limit,remaining,next_limit,next_remaining)
print("HTTP_REDIS_"+phase.upper()+"_PASS",status,data["id"],limit,remaining,next_limit,next_remaining,flush=True)
