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
    remaining=int(res.headers["X-RateLimit-Remaining"])
    status=res.status
with urllib.request.urlopen(base+"/api/users/1",timeout=5) as res:
    assert res.status==200 and res.headers["X-RateLimit-Store"]=="redis"
    next_remaining=int(res.headers["X-RateLimit-Remaining"])
    assert next_remaining==remaining-1
print("HTTP_REDIS_"+phase.upper()+"_PASS",status,data["id"],remaining,next_remaining)
