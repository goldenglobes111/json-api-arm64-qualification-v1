# Python JSON API Server Configuration

**English** | [Tiếng Việt](CONFIGURATION.vi.md)

## Environment Variables

Configuration comes from environment variables and an optional `.env` file. Copy `.env.example` to get started. To change the port when using `run.sh`, set `PORT` in the shell environment.

### Variables

| Variable               | Default     | Description                            |
|------------------------|-------------|----------------------------------------|
| `APP_ENV`               | `development` | Application environment                |
| `DEBUG_SQL`             | `false`       | Enable SQL query logging               |
| `HTTP_LOG_ENABLED` | `true` | Enable JSON HTTP request logs on stdout; startup-only, not persisted in settings. |
| `PORT`                 | `3000`      | Server port                            |
| `DB_PATH`              | `./storage/data.db` | SQLite database file path      |
| `REDIS_URL`            | _(none)_    | Redis connection URL (takes priority). Format: `redis://user:password@host:port/db` |
| `REDIS_HOST`           | `127.0.0.1` | Redis host                             |
| `REDIS_PORT`           | `6379`      | Redis port                             |
| `REDIS_DB`             | `0`         | Redis database index                   |
| `REDIS_PASSWORD`       | _(none)_    | Redis password (for `AUTH`)            |
| `RATE_LIMIT_ENABLED`   | `true`      | Enable/disable rate limiting           |
| `RATE_LIMIT_MAX`       | `100`       | Max requests per time window           |
| `RATE_LIMIT_WINDOW_MS` | `60000`     | Time window in milliseconds (default 1 min) |
| `TRUSTED_PROXIES` | `["127.0.0.1","::1"]` | JSON array of IPs/CIDRs allowed to set `X-Forwarded-For` or `X-Real-IP`. |
| `SEED_API_BASE_URL`    | `https://jsonplaceholder.typicode.com` | Base URL for seed data API |
| `SEED_DATA_ON_STARTUP` | `false` | Seed remote demo data during container startup (container bootstrap control, not a runtime setting) |
| `SEED_TIMEOUT_SECONDS` | `60` | Total timeout for the opt-in demo-data seed; the container fails if it expires |
| `MAX_BODY_SIZE`        | `1048576`   | Max CRUD request body size in bytes |
| `DEFAULT_PAGE_SIZE`   | `10`        | Default number of results per page for `_page`/`_limit` pagination |
| `MAX_PAGE_SIZE`       | `100`       | Maximum number of results returned per request |
| `ADMIN_KEY`           | `""`        | Master key to authenticate admin API requests (Bearer token) |
| **Runtime updates**   | —           | Patching `RATE_LIMIT_ENABLED`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `DEBUG_SQL`, `DEFAULT_PAGE_SIZE`, `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_DB`, or `REDIS_PASSWORD` via the admin API applies changes immediately in the handling worker; reload other workers |

## Runtime Settings

14 settings are persisted in the `settings` table and loaded at startup:

| Key | Default | Type | Description |
|---|---|---|---|
| `APP_ENV` | `development` | string | Application environment |
| `PORT` | `3000` | int | HTTP server port |
| `DB_PATH` | `./storage/data.db` | string | SQLite database path |
| `DEBUG_SQL` | `false` | bool | Enable SQL query logging |
| `REDIS_HOST` | `127.0.0.1` | string | Redis server hostname |
| `REDIS_PORT` | `6379` | int | Redis server port |
| `REDIS_DB` | `0` | int | Redis database index |
| `REDIS_URL` | _(empty)_ | string | Full Redis URL (overrides host/port/db) |
| `REDIS_PASSWORD` | _(empty)_ | string | Redis password |
| `RATE_LIMIT_ENABLED` | `true` | bool | Enable rate limiting |
| `RATE_LIMIT_MAX` | `100` | int | Max requests per window |
| `RATE_LIMIT_WINDOW_MS` | `60000` | int | Window duration in ms |
| `DEFAULT_PAGE_SIZE` | `10` | int | Pagination page size |
| `ADMIN_KEY` | _(empty)_ | string | Admin auth key (argon2-hashed) |

Settings are seeded from the pydantic `Settings` object on first start with a fresh database, so environment variables and the `.env` file take precedence over the typed defaults shown above. On subsequent starts, seeding is skipped if the `settings` table is already populated. The admin API persists changes to the database. Overrides to Redis, rate limiting, query logging, and cached settings take effect in the worker that handles the request. Restart other workers to reload persisted settings. The `ADMIN_KEY` can also be set or rotated outside the API via `./scripts/run.sh db:set-admin-key` (with the secret as an argument, or entered interactively without echo) — in development this also updates `.env`.

`HTTP_LOG_ENABLED` is separate from `DEBUG_SQL`: restart the application to change HTTP logging. Shared Redis does not synchronize runtime configuration across workers. Protect .env because the CLI can write the plaintext bootstrap key there; the settings table stores the Argon2 hash of the admin key.

[Back to the README](../README.md)

### Admin authentication header

`HEADER_ADMIN_AUTHENTICATION=Authorization`. Admin request header at startup; Authorization uses Bearer, custom headers use raw tokens. Not a database setting.
