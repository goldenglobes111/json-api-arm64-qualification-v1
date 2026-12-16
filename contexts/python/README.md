# Python JSON API Server

[![Python 3.11+](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](https://www.python.org/)
[![CI](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/ci.yml/badge.svg)](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/ci.yml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Release](https://img.shields.io/github/v/release/dangkhoa2016/Python-JSON-API-Server)](https://github.com/dangkhoa2016/Python-JSON-API-Server/releases/tag/v1.0.0)
[![GHCR](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/publish-docker-images.yml/badge.svg)](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/publish-docker-images.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 🌐 Language / Ngôn ngữ: **English** | [Tiếng Việt](README.vi.md)

A self-hosted, asynchronous REST API for frontend development, rapid prototyping, API integration testing, and backend engineering education. Built with **FastAPI**, async **SQLAlchemy**, SQLite, and optional Redis, it offers persistent CRUD, flexible resource queries, runtime administration, rate limiting, and structured HTTP request logging.

**Intended use:** Resource write endpoints are unauthenticated. Use only synthetic or non-sensitive data; control network access before exposing the API beyond localhost.

[Quick start](#quick-start) · [Docker](#docker) · [Architecture](#architecture) · [API](#api-endpoints) · [Configuration](#configuration) · [HTTP logging](#http-request-logging) · [Testing](#testing) · [Documentation](#documentation)

## Choose an implementation

| Project | Stack | UI | List response |
|---|---|---|---|
| [Node.js](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) | Node.js / SQLite | None | JSON array |
| [Python](https://github.com/dangkhoa2016/Python-JSON-API-Server) | FastAPI / SQLite | Swagger / ReDoc | JSON array |
| [Dashboard UI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI) | Hono / SQLite | Vue 3 | `{ data, total }` |

## Highlights

- **FastAPI + async SQLAlchemy** — Modern Python async stack with type-safe Pydantic schemas and automatic OpenAPI docs.
- **Multi-tier rate limiting** — Two-tier fallback: Redis (atomic Lua) → in-memory (LRU, 10k entries). Circuit breaker, CIDR-based trusted proxy extraction, and escalating block durations.
- **Docker-ready** — Multi-stage build, **non-root user**, automated DB setup on start, `.env` files excluded. SQLite data persists in a Docker volume.
- **Runtime configuration** — Update rate-limit and Redis settings via admin API and persist them in the database; changes apply immediately in the handling worker. Other workers must reload persisted settings.
- **Administrator authentication** — Admin passwords hashed with argon2, results cached with 5s TTL and 1k-entry LRU. CRUD request bodies limited to 1 MB.
- **Structured HTTP logging** — JSON records on stdout with method, path, status, and processing duration.
- **Cascade deletes** — Deleting a user removes their posts, albums, and todos. Deleting a post removes its comments. Deleting an album removes its photos.

## Quick Start

Requires Python >= 3.11; CI tests 3.11 and 3.12, and the Docker image uses 3.11. Redis is optional.

```bash
git clone https://github.com/dangkhoa2016/Python-JSON-API-Server.git
cd Python-JSON-API-Server
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
mkdir -p storage
uvicorn app.main:app --host 127.0.0.1 --port 3000 --no-access-log
```

The server creates tables and loads local settings at startup. Resource lists are empty with a fresh database. For a demo, run `./scripts/run.sh db:setup` before starting. This command fetches sample records from JSONPlaceholder over the network.

Server commands in `scripts/run.sh` bind to `0.0.0.0`. For a local-only demo, use the Uvicorn command above.

Open a second terminal to check the server or view [Swagger UI](http://localhost:3000/docs). Swagger provides JSON body examples for POST, PUT and PATCH on the six resources. Select the matching table and example; related records require an existing parent ID. See the [curl examples](#examples) for CRUD on a demo database.

```bash
curl --retry 10 --retry-connrefused -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/posts
```

## Docker

### Pull from GHCR

```bash
IMAGE=ghcr.io/dangkhoa2016/python-json-api-server:latest
docker pull "$IMAGE"
```

The workflow publishes Linux AMD64 and ARM64 images after `CI` passes on `main`. Use `latest-<short-sha>` to deploy a specific commit. See the [release notes](https://github.com/dangkhoa2016/Python-JSON-API-Server/releases/tag/v1.0.0) for published image references.

### Build from source

```bash
docker build -t python-json-api-server .
IMAGE=python-json-api-server
```

### Run the container

```bash
docker run -d -p 127.0.0.1:3000:3000 -v json-api-python-data:/app/storage --name python-json-api-server "$IMAGE"
```

The container entrypoint runs in a fixed order:

1. Migrate the schema.
2. Seed local application settings.
3. Seed remote demo data — only when `SEED_DATA_ON_STARTUP=true`.
4. Start the server command.

| Mode | `SEED_DATA_ON_STARTUP` | Result |
|---|---:|---|
| Production/default | `false` | Migrate and seed local settings only; never call the external sample provider. |
| Demo | `true` | Migrate, seed settings, then idempotently seed sample data before the server starts. |

A demo deployment with the flag enabled **fails visibly** if the sample-data seed times out or the provider errors — it never starts as an empty "successful" demo. The opt-in seed runs within a single total timeout of `SEED_TIMEOUT_SECONDS` (default `60`).

#### Demo (with sample data)

```bash
docker run -d -p 127.0.0.1:3000:3000 \
  -e SEED_DATA_ON_STARTUP=true \
  -e SEED_TIMEOUT_SECONDS=60 \
  -v json-api-python-demo-data:/app/storage \
  --name python-json-api-server-demo "$IMAGE"
```

For deployments that manage their own data, operators can seed or re-seed sample resources explicitly with `python -m scripts.db_seed` (or `./scripts/run.sh db:seed`) — a maintenance command, not a required post-deploy step.

### Environment Variables

Use a separate configuration file and keep credentials out of Git. The container commands are alternatives; pass configuration with `--env-file /path/to/server.env` when needed. Stop and remove the previous container before reusing its name or port (keep its volume). Redis is optional. If you already have Redis on a Docker network, join that network with `--network` and configure `REDIS_URL` or `REDIS_HOST` to an address resolvable from the container. For a source installation, local Redis can use `REDIS_URL=redis://127.0.0.1:6379/0`. See the [configuration guide](docs/CONFIGURATION.md).

### Notes

- The container runs as a non-root `app` user.
- Database files persist in `/app/storage` (declared as a `VOLUME`). Data is preserved across restarts; when the demo seed is enabled it is skipped automatically if the resource data already exists.
- `.env` and `.env.*` files are **excluded** by `.dockerignore` and are **not copied** into the image.
- The entrypoint migrates the schema and seeds local settings, then seeds remote demo data only when `SEED_DATA_ON_STARTUP=true`.
- The container always listens on port `3000` (hardcoded in the image) — the `PORT` environment variable only applies to `./scripts/run.sh` runs outside of Docker.

### Container smoke test

```bash
# Build and run with fresh SQLite volume
./scripts/container_smoke.sh python-json-api-server:smoke
```

Each invocation creates its own container, volume, and network, polls `/health` (30-second timeout), and cleans up only those resources on exit. It runs the built image ID rather than a mutable tag, so concurrent invocations do not reuse another run’s container or data.

## Architecture

HTTP logging wraps CORS, rate limiting, and trailing-slash normalization. Admin routes use a separate Bearer authentication dependency; Redis serves rate limiting, not general resource storage.

```mermaid
flowchart TD
    Client[HTTP client] --> App[FastAPI / ASGI]
    App --> Log[HTTP logging]
    Log --> CORS[CORS]
    CORS --> Limit[Rate limiter]
    Limit --> Redis[(Optional Redis)]
    Limit --> Memory[Process-local fallback]
    Limit --> Slash[Trailing slash normalization]
    Slash --> Resource[Resource routes]
    Slash --> Admin[Admin routes]
    Slash --> System[System routes]
    Admin --> Auth[Bearer authentication]
    Auth --> Services[Services / SQLAlchemy]
    Resource --> Services
    System --> Services
    Services --> DB[(SQLite)]
```

## Technologies Used

- **Python >= 3.11** — runtime
- **FastAPI** — async web framework
- **SQLAlchemy 2.0** (async mode) — ORM with async SQLite via aiosqlite
- **aiosqlite** — async SQLite driver
- **Redis** (optional) — rate limiting via Lua scripts
- **argon2-cffi** — secure password hashing for admin authentication
- **pydantic-settings** — environment-based configuration
- **uvicorn** — ASGI server
- **pytest + httpx** — testing

## Scripts

`run.sh` provides a unified CLI for database, server, and testing commands.

```bash
./scripts/run.sh <command>
```

### Database

| Command            | Description                                     |
|--------------------|-------------------------------------------------|
| `db:setup`         | Run migrate + seed + seed-settings (full setup) |
| `db:migrate`       | Create all 7 tables                             |
| `db:seed`          | Seed data from JSONPlaceholder                  |
| `db:seed-settings` | Seed default settings from environment          |
| `db:set-admin-key` | Set/rotate `ADMIN_KEY` in DB (writes `.env` in development) |

### Server

| Command | Description                                        |
|---------|----------------------------------------------------|
| `start` | Start uvicorn on port `$PORT` (default: 3000)      |
| `prod`  | Start in production mode (2 workers, no reload)    |
| `dev`   | Start with auto-reload on code changes             |

### Testing

| Command         | Description                                        |
|-----------------|----------------------------------------------------|
| `test`          | Run all tests                                      |
| `test:watch`    | Run tests in watch mode                            |
| `test:coverage` | Run tests + generate HTML report in `htmlcov/`     |

```bash
./scripts/run.sh test              # run all tests
./scripts/run.sh test --no-cov -k "test_"   # pass extra args to pytest
./scripts/run.sh test:coverage     # generate HTML coverage report
```

## Configuration

Copy [`.env.example`](.env.example) to `.env` to customize Redis, the SQLite path, or the admin key. Use a JSON array for `TRUSTED_PROXIES`, for example `["127.0.0.1","::1"]`. See the [configuration guide](docs/CONFIGURATION.md) for available options and database-backed settings.

## API Endpoints

### Resources

| Method   | Path                        | Description                  |
|----------|-----------------------------|------------------------------|
| `GET`    | `/api/users`                | List users (paginated)               |
| `GET`    | `/api/users/:id`            | Get user by ID               |
| `GET`    | `/api/users/:id/posts`      | Posts by user                |
| `GET`    | `/api/users/:id/albums`     | Albums by user               |
| `GET`    | `/api/users/:id/todos`      | Todos by user                |
| `GET`    | `/api/posts`                | List posts (paginated)               |
| `GET`    | `/api/posts/:id`            | Get post by ID               |
| `GET`    | `/api/posts/:id/comments`   | Comments on post             |
| `GET`    | `/api/comments`             | List comments (paginated)            |
| `GET`    | `/api/albums`               | List albums (paginated)              |
| `GET`    | `/api/albums/:id/photos`    | Photos in album              |
| `GET`    | `/api/photos`               | List photos (paginated)              |
| `GET`    | `/api/todos`                | List todos (paginated)               |
| `POST`   | `/api/:table`               | Create a new resource        |
| `PUT`    | `/api/:table/:id`           | Replace resource entirely    |
| `PATCH`  | `/api/:table/:id`           | Partial update               |
| `DELETE` | `/api/:table/:id`           | Delete resource              |

> **Cascade deletes**: Deleting a `user` removes their `posts`, `albums`, and `todos`. Deleting a `post` removes its `comments`. Deleting an `album` removes its `photos`.

> **Body contract**: All `POST`, `PUT`, and `PATCH` requests must have a JSON object body. Non-object bodies (`null`, array, string, number, empty) are rejected with `400 Bad Request`. `POST` creates a new resource (missing fields use defaults). `PUT` performs a full replacement — all fields are written from the request body, and unspecified fields are set to their default values. `PATCH` performs a partial update — only the specified fields are changed.

> **Note**: The `settings` table is **not** exposed via the generic CRUD endpoints — `/api/settings` returns `404`. Settings can only be read and updated through the admin API (`GET /api/admin/settings`, `PATCH /api/admin/settings/:key`).

> **Note**: Write endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) are intentionally open — anyone can create, overwrite, or delete resources, mirroring JSONPlaceholder semantics. SQLite persists changes across restarts when you keep the database file or volume. Admins can reset sample data via `POST /api/admin/reset-database`.

### Query String Filtering & Pagination

Examples using sample IDs assume demo data has been seeded; adjust IDs to match your data.

```bash
# Filter posts by userId
curl -fsS 'http://localhost:3000/api/posts?userId=1'

# Filter todos by userId and completed status
curl -fsS 'http://localhost:3000/api/todos?userId=1&completed=false'

# Filter comments by postId
curl -fsS 'http://localhost:3000/api/comments?postId=1'
```

Filterable columns vary by table (e.g., `title`, `email`, `username`). The `completed` field accepts `true`/`false` strings.

### Pagination

| Param     | Description                                    | Example                      |
|-----------|------------------------------------------------|------------------------------|
| `_page`   | Page number (1-based), used with `_limit`      | `?_page=1&_limit=10`        |
| `_limit`  | Items per page (default: `DEFAULT_PAGE_SIZE`)  | `?_page=2&_limit=5`         |
| `_start`  | Offset index for slicing                       | `?_start=10&_end=20`        |
| `_end`    | End index (exclusive) for slicing              | `?_start=0&_end=5`          |

All resource lists use `DEFAULT_PAGE_SIZE` (10) by default and cap results at `MAX_PAGE_SIZE` (100), including offset-only requests. Reversed ranges return HTTP 400. Nested routes always enforce the parent ID. List responses are JSON arrays, not objects with data/total fields.

### Search

Search across text columns using the `q` parameter. Searchable columns vary by table:

| Table      | Searchable columns                        |
|------------|-------------------------------------------|
| `users`    | `name`, `username`, `email`               |
| `posts`    | `title`, `body`                           |
| `comments` | `name`, `email`, `body`                   |
| `albums`   | `title`                                   |
| `photos`   | `title`                                   |
| `todos`    | `title`                                   |

```bash
# Search posts by title or body
curl -fsS 'http://localhost:3000/api/posts?q=first'

# Combine search with filter
curl -fsS 'http://localhost:3000/api/posts?q=Post&userId=1'

# Search todos
curl -fsS 'http://localhost:3000/api/todos?q=groceries'
```

### Sorting

| Param    | Values         | Description                          |
|----------|----------------|--------------------------------------|
| `_sort`  | column name    | Column to sort by                    |
| `_order` | `asc` / `desc` | Sort direction (default: `asc`)      |

```bash
# Sort posts by title ascending
curl -fsS 'http://localhost:3000/api/posts?_sort=title&_order=asc'

# Sort posts by title descending
curl -fsS 'http://localhost:3000/api/posts?_sort=title&_order=desc'

# Combine sort with pagination
curl -fsS 'http://localhost:3000/api/posts?_sort=id&_order=desc&_limit=2'
```

### System Endpoints

| Path                              | Description                          |
|-----------------------------------|--------------------------------------|
| `GET /`                           | API info with available endpoints    |
| `GET /api`                        | API info (same as above)             |
| `GET /health`                     | Server status (DB, Redis, tables, rate limit config) |
| `GET /api/health`                 | Same as above                        |
| `GET /docs`                       | Interactive API docs (Swagger UI)    |
| `GET /redoc`                      | ReDoc API docs                       |
| `GET /openapi.json`               | OpenAPI schema                       |
| `GET /favicon.ico`                | Favicon (not in OpenAPI schema)      |
| `GET /favicon.png`                | Favicon PNG (not in OpenAPI schema)  |
| `GET /api/admin/settings`         | List all settings (requires auth)    |
| `PATCH /api/admin/settings/:key`  | Update a setting value — rate-limit and Redis changes apply in the handling worker (requires auth) |
| `POST /api/admin/reset-database`  | Clear data tables and re-seed from JSONPlaceholder (requires auth) |

### Admin API

Admin endpoints require a Bearer token verified against the stored credential, and a non-empty `ADMIN_KEY` environment value enables the admin API. Settings are persisted in the database.

```bash
read -rsp 'Admin key: ' ADMIN_TOKEN; echo

# List all settings
curl http://localhost:3000/api/admin/settings \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Update a setting
curl -X PATCH http://localhost:3000/api/admin/settings/RATE_LIMIT_MAX \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"value": "120"}'

unset ADMIN_TOKEN
```

**Optional destructive reset:** run the following block only on a disposable local demo. It clears resource data and fetches sample data from the external provider.

```bash
read -rsp 'Admin key: ' ADMIN_TOKEN; echo
# Disposable local demo ONLY: reset database and fetch sample data
curl -X POST http://localhost:3000/api/admin/reset-database \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirm": true}'
unset ADMIN_TOKEN
```

The `ADMIN_KEY` is hashed with **argon2** before storage. When updating the password via `PATCH /api/admin/settings/ADMIN_KEY`, the new value is automatically hashed. The database stores Argon2 hashes, not plaintext admin keys. Protect the environment and development .env file; the CLI can store the bootstrap key there in plaintext. Verification cache keys also hold tokens in process memory.

**Bootstrapping / rotating `ADMIN_KEY`:** Admin authentication has two cooperating components — the `ADMIN_KEY` **environment variable** (or `.env` in development) acts as a master switch (admin APIs are disabled while it is empty), and the **`settings` table** stores the argon2-hashed credential that Bearer tokens are verified against. On first start with a fresh database, the settings seed copies the env value (hashed) into that table.

As a result, a server started with an empty `ADMIN_KEY` is locked out of the admin API — even after seeding, because seeding only records what the environment provided. To set or rotate the key without deleting the database, enter it interactively without echo (avoid passing real keys as command arguments):

```bash
./scripts/run.sh db:set-admin-key
```

This hashes the value and upserts it into the `settings` table. In development it also writes `ADMIN_KEY` into `.env`, so the auth gate passes on the next start — restart the server after running it. The key must be non-empty and contain no whitespace; a warning is printed when it is shorter than 12 characters. In non-development environments, the CLI only updates the database — set the `ADMIN_KEY` env var yourself.

**Runtime configuration updates**: When patching rate-limit settings (`RATE_LIMIT_ENABLED`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`), logging or pagination settings (`DEBUG_SQL`, `DEFAULT_PAGE_SIZE`), or Redis connection settings (`REDIS_HOST`, `REDIS_PORT`, `REDIS_DB`, `REDIS_PASSWORD`, `REDIS_URL`), the server persists changes and applies them immediately in the handling worker. Restart other workers to reload persisted settings. Shared Redis counters do not synchronize worker configuration.

Argon2 verification results are **cached in-memory for 5 seconds** per token, avoiding repeated hashing on consecutive admin requests. On error, the result is also cached as invalid — failing closed if verification raises an exception. Caching reduces repeated verification cost; it is not a guarantee against side channels.

---

The Node.js and Python implementations share the resource contract: JSON objects with declared field types, bounded pagination, recursive cascade deletes, and matching HTTP status codes. Error response envelopes and framework-specific documentation remain implementation-specific. Configure trusted proxies explicitly using `TRUSTED_PROXIES` (JSON array of IPs/CIDRs); the default trusts only loopback. Requests made during an active block do not extend it.

## Response Headers

Responses include CORS and rate-limit headers:

```
Access-Control-Allow-Origin: *                 ← present only when the request carries an Origin header (browser/CORS)
X-RateLimit-Limit:     100                     ← per-method: 100 (GET/HEAD), 50 (POST/PUT/PATCH), 33 (DELETE)
X-RateLimit-Remaining: 99
X-RateLimit-Reset:     <epoch seconds>         ← absolute Unix timestamp of the window/block expiry
X-RateLimit-Store:     redis                   ← "redis" or "memory"
```

The `X-RateLimit-*` headers are sent only when rate limiting is enabled, the request hits a rate-limited route (not `/health`, `/api/health`, or `/favicon.ico`), and the client IP can be determined.

When the rate limit is exceeded, a `429 Too Many Requests` response is returned with a `Retry-After` header:

```
X-RateLimit-Limit:     100
X-RateLimit-Remaining: 0
X-RateLimit-Reset:     <epoch seconds>         ← absolute Unix timestamp when the block expires
X-RateLimit-Store:     redis
Retry-After:           300
```

```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Max 100 requests per 60s window.",
  "retryAfter": 300
}
```

> **Multi-worker note:** the in-memory rate-limit store is per-process. When running multiple uvicorn workers (`./scripts/run.sh prod`, which uses 2 workers), counts are not shared between workers. For consistent global limits across workers, point `REDIS_URL` (or the `REDIS_HOST`/`REDIS_PORT` settings) at a shared Redis instance.

---

## Examples

Run this example only on a disposable local demo with seeded data (user ID 1 must exist; jq is required). Update and delete only the newly created post.

```bash
curl -fsS http://localhost:3000/api/users
POST_ID=$(curl -fsS -X POST http://localhost:3000/api/posts \
  -H "Content-Type: application/json" \
  -d '{"userId": 1, "title": "Hello", "body": "World"}' | jq -er '.id') || exit 1
curl -fsS -X PATCH "http://localhost:3000/api/posts/$POST_ID" \
  -H "Content-Type: application/json" \
  -d '{"title": "Updated title"}'
curl -fsS -X DELETE "http://localhost:3000/api/posts/$POST_ID"
```

## Database

- **7 tables:** `users`, `posts`, `comments`, `albums`, `photos`, `todos`, `settings`
- **WAL mode** for better concurrent read performance
- **Foreign keys** enforced via `PRAGMA foreign_keys=ON`
- **Sample data** (typical provider counts; actual data can vary) fetched from [JSONPlaceholder](https://jsonplaceholder.typicode.com) when you run the seed command or enable container demo mode:
  - 10 users (with `address` and `company` stored as JSON, parsed on read)
  - 100 posts
  - 500 comments
  - 100 albums
  - 5000 photos
  - 200 todos
- 14 persisted settings (separate from demo resources)

## HTTP request logging

By default the ASGI middleware writes one JSON record to stdout when HTTP handling completes, with duration in milliseconds (not end-to-end network latency). If an exception occurs before the response starts, the recorded status defaults to 500.

```json
{"event":"http_request","method":"GET","path":"/api/users","status":200,"duration_ms":3.21}
```

This record excludes query strings, headers, and bodies; do not put secrets in URL paths. It does not sanitize all application logs. Set `HTTP_LOG_ENABLED=false` before startup and restart to change the flag. It is not a database-backed setting and is separate from `DEBUG_SQL`. Bundled Uvicorn commands disable built-in access logs; use `--no-access-log` for manual launches.

## Testing

The suite contains **528 tests**, with a **100% statement and branch coverage requirement in the configured application scope**. CI runs Python 3.11/3.12 and a Docker smoke test.

Uses **pytest** with **pytest-asyncio** for async test support and **httpx** for HTTP client testing.

```bash
./scripts/run.sh test              # Run all tests (coverage shown via pyproject.toml addopts)
./scripts/run.sh test -v           # Verbose output
./scripts/run.sh test --no-cov -k "test_"   # Run specific tests
./scripts/run.sh test:coverage     # Generate HTML coverage report in htmlcov/
```

See the [testing guide](docs/TESTING.md) for targeted runs, CI checks, and coverage reports.

### HTTP rate limit acceptance

Use a fresh, dedicated local test instance with a new database, one worker and no concurrent requests. Start it with `RATE_LIMIT_ENABLED=true`, `RATE_LIMIT_MAX=6`, and `RATE_LIMIT_WINDOW_MS=60000`. Bash, curl and jq are required.

```bash
BASE_URL=http://127.0.0.1:3000 MAX_REQUESTS=6 bash manual/rate-limit.sh
```

The script asserts HTTP 200/429, counters, headers, Retry-After and health exemption. Set `EXPECTED_STORE=redis` when Redis is configured; memory is the default. On a fresh instance per invocation, use `MODE=method METHOD=POST` (or HEAD/GET/PUT/PATCH/DELETE) to check method-specific limits. `MODE=disabled` requires a server started with rate limiting off. `MODE=runtime` requires a fresh server with rate limiting off and the admin credential in `ADMIN_KEY`; it changes settings on the test instance. `WAIT_FOR_RECOVERY=true` checks recovery after the actual block duration; the wait is skipped by default. Failures return a nonzero exit code. Do not run against shared servers or real data.

## Documentation

- [Configuration](docs/CONFIGURATION.md)
- [Testing](docs/TESTING.md)
- [Contributing](.github/CONTRIBUTING.md)
- [Local OpenAPI](http://localhost:3000/docs)

## Similar Projects

- [Node.js JSON API Server](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) — JavaScript REST API built with Node.js built-ins, SQLite, and a custom Redis client.
- [JSON API Server With Dashboard UI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI) — TypeScript application with a Vue dashboard and REST and tRPC APIs.

## Deployment documentation

- [Deploying to Modal](docs/DEPLOYMENT-ON-MODAL.COM.md)

## License

[MIT](LICENSE). See [asset attribution](public/license.md) for third-party favicon artwork; the source-code MIT license does not override the asset terms.

### Portable runtime configuration

Set `SEED_API_BASE_URL` to a compatible seed provider (default `https://jsonplaceholder.typicode.com`; no trailing slash). The six collections must return JSON arrays with compatible fields and foreign keys. Changing the URL does not replace an existing database.

Set `HEADER_ADMIN_AUTHENTICATION` to choose the admin request header at process startup (default `Authorization`). `Authorization` uses `Bearer <token>`; a custom header such as `X-Auth-Token` or `Master-Admin-Token` uses the raw application credential. Custom headers do not fall back to another header. Restart the process after changing the environment; no image rebuild or database migration is required. The hosting gateway must forward the chosen header.

### Redis and reverse proxy deployment

Docker starts a local Redis process by default when no external Redis connection is configured. Redis listens only on loopback and does not persist counters to disk. Counters may restart when the container is replaced. Set `LOCAL_REDIS_ENABLED=false` to manage Redis externally while preserving its connection configuration. Memory fallback is not Redis availability: verify `X-RateLimit-Store` on a rate-limited request.

Configure `TRUSTED_PROXIES` with verified trusted proxy IPs/CIDRs for your actual infrastructure. No specific reverse proxy or Cloudflare is required; direct requests use the connection peer IP. Trust forwarding headers only from a verified proxy chain that sanitizes them. Do not use trust-all CIDRs.

The Modal deployment sets `HEADER_ADMIN_AUTHENTICATION=Master-Admin-Token` to separate application administration from infrastructure authentication. Supply the raw admin key in that header, without the Bearer prefix. Public CRUD does not require authentication.
