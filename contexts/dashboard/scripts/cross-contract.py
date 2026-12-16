#!/usr/bin/env python3
"""Compare three independently running APIs on disposable, initially empty databases."""
import argparse
import json
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def request(base, method, path, body=None, raw=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = Request(base + "/api" + path, data=data, method=method,
                  headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=10) as response:
            return response.status, json.loads(response.read())
    except HTTPError as error:
        return error.code, json.loads(error.read())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", required=True)
    parser.add_argument("--python", required=True)
    parser.add_argument("--dashboard", required=True)
    args = parser.parse_args()
    bases = [args.node.rstrip("/"), args.python.rstrip("/"), args.dashboard.rstrip("/")]
    if len(set(bases)) != 3 or any(urlsplit(b).hostname not in {"127.0.0.1", "localhost", "::1"} for b in bases):
        parser.error("Use three distinct loopback addresses for disposable test instances.")
    cases = 0

    def check(label, method, path, status=200, body=None, raw=None, expected=None, total=None):
        nonlocal cases
        results = [request(b, method, path, body, raw) for b in bases]
        assert all(code == status for code, _ in results), (label, results)
        if status < 400:
            rows = [data for _, data in results]
            if isinstance(rows[0], list):
                envelope = rows[2]
                assert isinstance(envelope, dict) and set(envelope) == {"data", "total"}, (label, envelope)
                assert isinstance(envelope["total"], int) and envelope["total"] >= len(envelope["data"]), (label, envelope)
                if total is not None:
                    assert envelope["total"] == total, (label, envelope)
                rows[2] = envelope["data"]
            assert rows[0] == rows[1] == rows[2], (label, rows)
            if expected is not None:
                assert expected(rows[0]), (label, rows)
        cases += 1
        print("PASS", label, flush=True)
        return results[0][1]

    # Never populate a database containing records.
    resources = ("users", "posts", "comments", "albums", "photos", "todos")
    for resource in resources:
        check("empty " + resource, "GET", "/" + resource, expected=lambda x: x == [], total=0)
    fixtures = {
        "users": [{"id":1,"username":"alice","name":"Alice","address":{"city":"A"}},
                  {"id":2,"username":"bob","name":"Bob"}],
        "posts": [{"id":1,"userId":1,"title":"Alpha","body":"Zulu"},
                  {"id":2,"userId":2,"title":"Beta","body":"Alpha"},
                  {"id":3,"userId":1,"title":"Alpha","body":"Alpha"}],
        "comments": [{"id":1,"postId":1,"body":"child"}],
        "albums": [{"id":1,"userId":1,"title":"album1"},{"id":2,"userId":2,"title":"album2"}],
        "photos": [{"id":i,"albumId":1 if i <= 65 else 2,"title":f"photo {i:03}"} for i in range(1,131)],
        "todos": [{"id":1,"userId":1,"title":"todo1","completed":False},
                  {"id":2,"userId":2,"title":"todo2","completed":True}],
    }
    # Fixtures are checked as they are created; no direct database writes.
    for resource, records in fixtures.items():
        for record in records:
            check(f"fixture {resource}/{record['id']}", "POST", "/" + resource, 201,
                  body=record, expected=lambda row, record=record: all(row[k] == v for k,v in record.items()))
    check("default pagination", "GET", "/photos", expected=lambda x: len(x)==10, total=130)
    check("maximum pagination", "GET", "/photos?_limit=1000", expected=lambda x: len(x)==100, total=130)
    check("offset only", "GET", "/photos?_start=1", expected=lambda x: len(x)==100, total=130)
    check("range cap", "GET", "/photos?_start=1&_end=1000", expected=lambda x: len(x)==100, total=130)
    check("page two", "GET", "/photos?_page=2&_limit=3", expected=lambda x:[r["id"] for r in x]==[4,5,6], total=130)
    check("reversed range", "GET", "/photos?_start=2&_end=1", 400)
    check("invalid decimal", "GET", "/photos?_limit=1.0", 400)
    check("invalid page", "GET", "/photos?_page=0", 400)
    check("nested conflict", "GET", "/users/1/posts?userId=2", expected=lambda x:x==[], total=0)
    check("nested collection", "GET", "/users/1/posts", expected=lambda x:len(x)==2, total=2)
    check("nested missing parent", "GET", "/users/9999/posts", 404)
    check("nested unsupported", "GET", "/posts/1/photos", 404)
    check("single-column sort", "GET", "/posts?_sort=id&_order=desc", expected=lambda x:[r["id"] for r in x]==[3,2,1])
    multi = [request(b, "GET", "/posts?_sort=title,body&_order=asc,desc") for b in bases]
    assert all(code == 200 for code, _ in multi), multi
    assert [[r["id"] for r in multi[0][1]], [r["id"] for r in multi[1][1]],
            [r["id"] for r in multi[2][1]["data"]]] == [[1,2,3],[1,2,3],[1,3,2]], multi
    cases += 1
    print("PASS documented multi-sort extension (Dashboard only)", flush=True)
    check("search", "GET", "/posts?q=Alpha", expected=lambda x:len(x)==3, total=3)
    check("exact filter", "GET", "/posts?title=Alpha", expected=lambda x:len(x)==2, total=2)
    wildcard = [request(b, "GET", "/posts?title=Al*") for b in bases]
    assert all(code == 200 for code, _ in wildcard), wildcard
    assert wildcard[0][1] == wildcard[1][1] == [] and [r["id"] for r in wildcard[2][1]["data"]] == [1,3], wildcard
    cases += 1
    print("PASS documented wildcard extension (Dashboard only)", flush=True)
    check("literal search escape", "GET", "/posts?q=%25", expected=lambda x:x==[], total=0)
    check("literal underscore escape", "GET", "/posts?q=_", expected=lambda x:x==[], total=0)
    check("boolean true", "GET", "/todos?completed=true", expected=lambda x:len(x)==1 and x[0]["completed"], total=1)
    check("boolean false", "GET", "/todos?completed=false", expected=lambda x:len(x)==1 and not x[0]["completed"], total=1)
    for raw in (b"null", b"[]", b"42", b'"str"', b"not-json", b""):
        check("invalid JSON " + repr(raw), "POST", "/posts", 400, raw=raw)
    for body in ({"unknown":1},{"title":1},{"userId":"1"}):
        check("invalid field " + repr(body), "POST", "/posts", 422, body=body)
    check("invalid boolean", "POST", "/todos", 422, body={"completed":1})
    check("FK conflict", "POST", "/posts", 409, body={"userId":99999})
    check("unique conflict", "POST", "/users", 409, body={"username":"alice"})
    check("duplicate id", "POST", "/users", 409, body={"id":1})
    check("update conflict", "PATCH", "/posts/1", 409, body={"userId":99999})
    check("create nullable", "POST", "/posts", 201, body={"id":100,"userId":None})
    check("PUT replacement", "PUT", "/posts/1", body={"userId":1,"title":"After"}, expected=lambda x:x["body"] is None)
    check("PATCH partial", "PATCH", "/posts/1", body={"body":"new"}, expected=lambda x:x["title"]=="After")
    check("empty PATCH", "PATCH", "/posts/1", body={}, expected=lambda x:x["body"]=="new")
    check("PUT todo default", "PUT", "/todos/2", body={"userId":2,"title":"new"}, expected=lambda x:not x["completed"])
    check("missing PATCH", "PATCH", "/posts/9999", 404, body={})
    check("missing PUT", "PUT", "/posts/9999", 404, body={})
    check("missing DELETE", "DELETE", "/posts/9999", 404)
    check("public settings hidden", "GET", "/settings", 404)
    for path in ("/posts/1","/comments/1","/albums/1","/photos/1","/todos/1","/users/1/posts","/comments","/photos"):
        check("warm cache " + path, "GET", path)
    check("cascade user", "DELETE", "/users/1")
    for path in ("/users/1","/posts/1","/posts/3","/comments/1","/albums/1","/photos/1","/todos/1","/users/1/posts"):
        check("deleted " + path, "GET", path, 404)
    check("cascade child collection", "GET", "/comments", expected=lambda x:x==[], total=0)
    check("cascade photo collection", "GET", "/photos", expected=lambda x:all(r["albumId"]==2 for r in x), total=65)
    check("unrelated resource", "GET", "/posts/2")
    check("nullable resource survives", "GET", "/posts/100")
    print(f"CROSS_CONTRACT_PASS={cases}/{cases}", flush=True)


if __name__ == "__main__":
    main()
