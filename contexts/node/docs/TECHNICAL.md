# Technical Documentation

> 🌐 Language / Ngôn ngữ: **English** | [Tiếng Việt](TECHNICAL.vi.md)

> Architecture, implementation notes, and internal design of json-api-server.

## Architecture

```
json-api-server/
├── bin/
│   └── start.js                 # Entry point — loads .env via src/config/load-env.js, starts server
├── src/
│   ├── config/
│   │   ├── index.js              # Centralized config — auto-loads dotenv via load-env.js, exports camelCase
│   │   ├── load-env.js           # Shared dotenv loader — auto-run on require, skips in production
│   │   ├── runtime-config.js     # Thread-safe in-memory config overrides for runtime updates (rate-limit, Redis)
│   │   └── setting-defs.js       # Setting definitions for 14 env vars (NODE_ENV, PORT, ADMIN_KEY, etc.)
│   ├── db/
│   │   ├── index.js              # SQLite layer (node:sqlite) — CRUD operations (reads config)
│   │   ├── migrate.js            # Table creation (standalone via npm run db:migrate)
│   │   ├── seed.js               # Fetches seed data from JSONPlaceholder API, auto-runs migrate
│   │   ├── seed-settings.js      # Seeds 14 env vars (NODE_ENV, PORT, ADMIN_KEY, etc.) into settings table
│   │   └── sql-logger.js         # Shared Proxy wrappers — logs exec/prepare/run/get/all to stderr
│   ├── middleware/
│   │   └── rate-limiter.js       # Rate limiter (Redis/in-memory, circuit breaker, escalating blocks)
│   ├── redis/
│   │   └── index.js              # Pure-Node Redis client via RESP protocol over TCP
│   ├── public/
│   │   ├── favicon.ico           # Favicon (ICO format)
│   │   ├── favicon.png           # Favicon (PNG format)
│   │   └── license.md            # Flaticon license file
│   └── server/
│       ├── index.js              # HTTP server, graceful shutdown, startup orchestration
│       └── route.js              # Route parser, request handlers, admin auth, favicon, runtime config updates
├── tests/
│   ├── config/
│   │   ├── config.test.js           # Config defaults and env var branches
│   │   └── load-env.test.js         # Load-env file loading chain and error paths
│   ├── db/
│   │   ├── database.test.js         # Database CRUD, pagination, search, sort, SQL injection, cascade delete
│   │   ├── migrate.test.js          # Migration success and failure paths
│   │   ├── seed.test.js             # Seed with real DB + mocked deps, JSONPlaceholder fetch
│   │   └── sql-logger.test.js       # SQL query logger wrapping
│   ├── middleware/
│   │   └── rate-limiter.test.js     # In-memory, Redis, circuit breaker, proxy IPs, updateConfig
│   ├── redis/
│   │   └── redis.test.js            # RESP protocol encoding/parsing, constructor options, eval, reconnect
│   ├── server/
│   │   ├── coverage-printlog.test.js # Printlog and server export V8 coverage
│   │   ├── graceful-shutdown.test.js # SIGINT/SIGTERM handler coverage
│   │   ├── index.test.js            # Server request handler, admin auth, graceful shutdown
│   │   ├── integration.test.js      # API integration tests — real HTTP + SQLite, runtime PATCH
│   │   └── route.test.js            # Route parsing, favicon, health, admin auth cache, runtime config
│   ├── README.md                    # Testing documentation (English)
│   ├── README.vi.md                 # Testing documentation (Vietnamese)
│   └── helpers/
│       ├── coverage.js              # Test-coverage utilities (save/restore/setEnv/clearCjs/configMockFactory)
│       ├── index.js                 # startServer / stopServer / request utilities
│       ├── mock-factory.js          # Mock factory helpers (mkDb/mkReq/mkRes/mkRedis/mkSettingsTable)
│       └── seed.js                  # Standalone script to create & seed temp DB
│   └── seed-settings-coverage.test.js  # Seed-settings.js V8 coverage
├── manual/
│   ├── admin.sh                 # Admin panel curl commands
│   ├── albums.sh                # Albums endpoints
│   ├── comments.sh              # Comments endpoints
│   ├── curl.sh                  # Quick curl commands
│   ├── health.sh                # Health endpoint
│   ├── inspect-queries.sql      # SQL queries for database inspection
│   ├── inspect.sh               # Database inspection script
│   ├── inspect-docker-data.sh   # Docker data inspection script
│   ├── photos.sh                # Photos endpoints
│   ├── posts.sh                 # Posts endpoints
│   ├── todos.sh                 # Todos endpoints
│   └── users.sh                 # Users endpoints
├── manual-test-coverage/
│   ├── README.md                    # Coverage verification documentation
│   └── verify-commit-coverage.sh    # Coverage verification script
├── Dockerfile                   # Docker image definition
├── docker-entrypoint.sh         # Container entrypoint script
├── .dockerignore                # Docker ignore rules
├── storage/                     # SQLite database files (auto-created)
├── temp/                        # Temporary files (gitignored)
├── .env                         # Base configuration (tried first in development — highest priority)
├── .env.dev                     # Development fallback (tried if .env not found)
├── .env.test                    # Test configuration (port 3001, separate DB, no rate limit)
├── .env.prod.example            # Production template (copy to .env.prod)
├── .env.example                 # Reference for all available variables
├── package.json                 # Metadata and scripts
├── LICENSE                      # MIT license
├── README.md                    # Documentation (English)
├── README.vi.md                 # Documentation (Vietnamese)
├── .gitignore                   # Git ignore rules
└── vitest.config.js             # Vitest test runner configuration
```

### Startup Flow

```
bin/start.js → src/config/load-env.js (loads .env per NODE_ENV, skipped in production)
  → src/server/index.js
      ├── src/config/index.js     (centralized config, auto-loads dotenv)
      ├── src/db/index.js         (SQLite CRUD)
      ├── src/redis/index.js      (pure RESP + AUTH + URL)
      └── src/middleware/rate-limiter.js (Redis || in-memory, circuit breaker, escalating blocks)

# Standalone scripts: npm run db:migrate / npm run db:seed / npm run db:setup (config loads dotenv automatically)
```

### Request Flow

```
HTTP Request → CORS headers → Rate limiter → Route parser → Handler → JSON Response
```

---

## Implementation Notes

- **Minimal runtime dependencies** — only `argon2` for admin password hashing; everything else uses Node.js built-in modules (`http`, `url`, `fs`, `path`, `net`, `node:sqlite`). `dotenv` is a dev dependency.
- **Pure RESP protocol** — the Redis client in `src/redis/index.js` implements the Redis serialization protocol over raw TCP sockets without any third-party library. Supports `AUTH` password authentication and `REDIS_URL` connection strings.
- **Centralized config** — all environment variables are read in `src/config/index.js` and exported as camelCase (`port`, `dbPath`, `redisOpts`, `rateLimitMax`, `dbDebugSql`, `sensitiveKeys`, etc.) for use across the codebase.
- **Rate limiter** — `src/middleware/rate-limiter.js` features a circuit breaker for Redis failures, CIDR-based trusted proxy IP extraction, escalating block durations (5m → 20m → 1h), atomic Redis Lua scripts, and an in-memory fallback with LRU eviction. `createRateLimiter()` accepts options directly instead of reading config lazily.
- **Runtime configuration** — Patching rate-limit or Redis settings via the admin API immediately applies changes through `RuntimeConfig` (in-memory overrides), avoiding server restarts. Rate-limit hot-swapping uses `rateLimiter.updateConfig()`; Redis reconnection uses `Redis.reconnect()`.
- **Testable seed script** — `src/db/seed.js` accepts `database` and `fetch` parameters via dependency injection, enabling full unit testing without mocking `require()`.
- **SQL query logging** — `src/db/sql-logger.js` exports `wrapDb`/`wrapStmt` Proxy wrappers that log `exec`, `prepare`, `run`, `get`, and `all` calls to stderr. `src/db/index.js` uses them via `getWrappedDb()` when `DEBUG_SQL=true`.
- **Multi-environment** — `src/config/index.js` requires `src/config/load-env.js` at module level, which chain-loads all dotenv files in priority order with `override: false` — existing `process.env` values and earlier files take precedence over later ones. Every consumer (server, migrate, seed) simply requires `src/config/index.js` and gets correct env values. In production, dotenv is skipped entirely — env vars must come from the deployment environment.
- **SQL injection prevention** — `src/db/index.js` validates `_sort` against a whitelist of known columns and quotes identifiers with `""`; LIKE wildcards (`%`, `_`) are escaped to prevent injection through the `q` parameter
- **Argon2 auth cache** — `src/server/route.js` caches `ADMIN_KEY` verification results in a `Map` with 5-second TTL and 1,000-entry limit, avoiding repeated argon2 hashing on burst admin requests
- **CORS** enabled on all routes
- **Graceful shutdown** — handles `SIGINT` and `SIGTERM` to close the server and Redis connection cleanly

## Configuration

Environment files are loaded by `src/config/load-env.js` (auto-run via `src/config/index.js`). All existing files in the chain are loaded with `override: false` — `process.env` values and earlier files take precedence over later ones. System env vars always take highest priority (e.g. `PORT=5000 npm start`).

`NODE_ENV` defaults to `development` if not set. In **production**, `dotenv` is **completely skipped** — set environment variables through your deployment environment instead (systemd, Docker, Kubernetes, etc.).

| NODE_ENV            | dotenv | Fallback chain (tried in order) |
|---------------------|--------|----------------------------------|
| `development`       | ✅     | `.env` ← `.env.dev` ← `.env.development` |
| `production-local`  | ✅     | `.env.prod` ← `.env.production` |
| `test`              | ✅     | `.env.test` |
| `production`        | ❌ skipped | _(use system env vars)_ |

### Variables

| Variable               | Default     | Description                            |
|------------------------|-------------|----------------------------------------|
| `PORT`                 | `3000`      | Server port                            |
| `DB_PATH`              | `./storage/data.db` | SQLite database file path      |
| `REDIS_URL`            | _(none)_    | Redis connection URL (takes priority). Format: `redis://user:password@host:port/db` |
| `REDIS_HOST`           | `127.0.0.1` | Redis host                             |
| `REDIS_PORT`           | `6379`      | Redis port                             |
| `REDIS_DB`             | `0`         | Redis database index                   |
| `REDIS_PASSWORD`       | _(none)_    | Redis password (for `AUTH`)            |
| `RATE_LIMIT_ENABLED`   | `true`      | Enable/disable rate limiting           |
| `RATE_LIMIT_MAX`       | `100`       | Max requests per time window           |
| `DEBUG_SQL`            | `false`     | Log all SQL queries to stderr (`true`/`false`) |
| `RATE_LIMIT_WINDOW_MS` | `60000`     | Time window in milliseconds (default 1 min) |
| `SEED_API_BASE_URL`    | `https://jsonplaceholder.typicode.com` | Base URL for seed data API |
| `MAX_BODY_SIZE`        | `1048576`   | Max request body size in bytes (minimum 1) |
| `DEFAULT_PAGE_SIZE`   | `10`        | Default number of results per page for `_page`/`_limit` pagination |
| `MAX_PAGE_SIZE` | `100` | Maximum resource results per request |
| `TRUSTED_PROXIES` | `["127.0.0.1","::1"]` | JSON array of trusted IPs or CIDRs |
| `SEED_DATA_ON_STARTUP` | `false` | Opt into container demo data |
| `ADMIN_KEY`           | _(none)_    | Master key to authenticate admin API requests (Bearer token) |
| **Runtime updates**   | —           | Patching `RATE_LIMIT_ENABLED`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_DB`, or `REDIS_PASSWORD` via the admin API applies changes immediately — no server restart needed |

### Admin authentication header

`HEADER_ADMIN_AUTHENTICATION=Authorization`. Admin request header at startup; Authorization uses Bearer, custom headers use raw tokens. Not a database setting.
