# Testing Guide

> 🌐 Language / Ngôn ngữ: **English** | [Tiếng Việt](TESTING.vi.md)

## Install Dependencies

```bash
pip install -e ".[dev]"
```

`pytest-cov`, `ruff`, and `mypy` are included in dev dependencies — coverage runs automatically every time `pytest` is executed.

## Quality Gates

CI checks Python 3.11 and 3.12; a Docker smoke job runs after both quality jobs pass. HTML coverage artifacts are available from the CI run.

Run these before pushing:

```bash
ruff check .           # Lint
ruff format --check .  # Check formatting
mypy app scripts       # Type check
pytest -v              # Tests + coverage
```

## Run All Tests + Coverage

```bash
pytest -v
```

Each run automatically prints statement and branch coverage at the end of the terminal; the full suite requires 100% configured statement and branch coverage for app.

## Run Tests by File

```bash
pytest tests/test_resources.py --no-cov -v        # CRUD routes
pytest tests/test_resources_extended.py --no-cov -v  # Extended CRUD tests
pytest tests/test_admin.py --no-cov -v            # Admin API
pytest tests/test_admin_extended.py --no-cov -v   # Extended admin tests
pytest tests/test_health.py --no-cov -v           # Health & Info
pytest tests/test_rate_limiter.py --no-cov -v     # Rate limiter
pytest tests/test_rate_limiter_extended.py --no-cov -v  # Extended rate limiter tests
pytest tests/test_auth_extended.py --no-cov -v    # Auth middleware
pytest tests/test_main.py --no-cov -v             # App entry point
pytest tests/test_redis_client.py --no-cov -v     # Redis client
pytest tests/test_request_logging.py --no-cov -v
pytest tests/test_schemas.py --no-cov -v          # Schema validation
pytest tests/test_services.py --no-cov -v         # Services
pytest tests/test_public.py --no-cov -v           # Favicon routes
pytest tests/test_scripts.py --no-cov -v          # Script & dependency contracts
```

## Run Tests by Class or Method

```bash
pytest tests/test_resources.py::TestCreatePost --no-cov -v
pytest tests/test_resources.py::TestCreatePost::test_create_post --no-cov -v
```

## Run Tests with Coverage

Coverage runs **automatically** thanks to the config in `pyproject.toml`:

```toml
[tool.pytest.ini_options]
addopts = "--cov=app --cov-branch --cov-report=term-missing"
```

Simply run:

```bash
pytest -v
```

To temporarily disable coverage:

```bash
pytest -v --no-cov
```

Generate HTML report:

```bash
pytest --cov-report=html -v
# Output in the htmlcov/ directory
```

## Test Architecture

### Fixtures (`tests/conftest.py`)

| Fixture | Description |
|---------|-------------|
| `test_engine` | Creates a temporary SQLite file per test so sessions can use independent connections |
| `test_db` | AsyncSession from test_engine |
| `seed_test_data` | Inserts sample data: 3 users, 5 posts, 5 comments, 2 albums, 5 photos, 5 todos, 3 settings |
| `test_app` | FastAPI test app with DB override, no lifespan, includes 5 routers (public, admin, health, info, resources) |
| `client` | `httpx.AsyncClient` connected to test_app via ASGI transport |

### Test Files (528 tests total)

| File | Description |
|------|----------|
| `test_resources.py` | List, Get, Create, Update (PUT/PATCH), Delete, Nested routes, Filtering, Pagination, Search, Sort, 404 |
| `test_resources_extended.py` | Extended CRUD: all resource types, edge cases, error handling |
| `test_admin.py` | Unauthorized access, authorized settings list, sensitive key masking, PATCH setting, reset database |
| `test_admin_extended.py` | Extended admin: update settings, reset database, mask settings, helper functions, Redis/rate limit updates |
| `test_admin_key.py` | `set_admin_key` script: secret validation, warnings, optional prompt, env file update |
| `test_auth_extended.py` | Auth cache (get/set/reset), admin auth check, token validation |
| `test_config.py` | Container bootstrap settings: demo seed flag and timeout defaults/overrides |
| `test_container_config.py` | Dockerfile, entrypoint opt-in seed flag, smoke script contract |
| `test_health.py` | Health check, Redis status, tables list, rate limit config, Info endpoints |
| `test_main.py` | App metadata, OpenAPI request bodies, lifespan, powered-by middleware, print banner, persisted settings |
| `test_public.py` | Favicon routes (`.ico` and `.png`) |
| `test_rate_limiter.py` | Rate limit headers, exempt routes (`/health`), non-exempt routes |
| `test_rate_limiter_extended.py` | Extended rate limiter: IP normalization, CIDR match, circuit breaker, in-memory fallback, client IP extraction |
| `test_redis_client.py` | Redis client: connect, ping, eval, quit, reconnect, connected property |
| `test_request_logging.py` | HTTP JSON logs, statuses, omitted query/headers/bodies, disabled mode, and exceptions |
| `test_schemas.py` | Pydantic schema validation for all models |
| `test_scripts.py` | Developer scripts, dependency contracts, bounded startup seed command |
| `test_services.py` | Seed data, seed settings, runtime config, database lifecycle |

### Rate Limiter Notes

- The in-memory fallback state is **per-process** — it does not synchronize across workers.
- **Redis is required for global rate limits** when running multiple workers or processes.
- The `_InMemoryStore.increment()` method uses `asyncio.Lock` to guarantee atomic increments under concurrent requests.

### Key Points

- API fixtures manage temporary SQLite files. Unit tests can use in-memory SQLite. The suite requires no external database or Redis service.
- `pytest-asyncio` with `asyncio_mode = "auto"` — no need for `@pytest.mark.asyncio`
- DB seed data is automatically reset via the `test_engine` fixture
- Admin auth tests use the helper function `_set_admin_key_env()` to set the env var `ADMIN_KEY=test-admin-key`
- The suite contains **528 tests**. Coverage requires **100% of application statements and branches (configured app scope)**. Use the test exit status to verify that all tests passed.

### Container Startup

Container bootstrap is covered by `test_container_config.py` entrypoint tests (with a fake `python` executable) plus Docker smoke tests:

- Production/default (`SEED_DATA_ON_STARTUP=false`): the entrypoint migrates the schema and seeds local settings only; it never invokes the remote demo-data seed.
- Demo (`SEED_DATA_ON_STARTUP=true`): the entrypoint migrates, seeds settings, then runs the bounded `scripts.db_seed_startup` before the server starts; a timeout or provider failure fails the container.
- Accepted true values: `1`, `true`, `TRUE`, `yes`, `YES`. Accepted false values: `0`, `false`, `FALSE`, `no`, `NO`, empty/unset. Any other value exits `2`.
- Sample resource data can also be loaded explicitly with `./scripts/run.sh db:seed` as a maintenance command.

## Troubleshooting

**Tests fail with "database is locked"**
→ Check that transactions are committed or rolled back and sessions are closed. SQLite serializes writers; use the per-test temporary database fixture and avoid sharing a writable test database across concurrent runs.

**Import error**
→ Run from the project root: `cd /path/to/Python-JSON-API-Server && pytest -v`

**Adding new tests**
→ Create a file `tests/test_<name>.py`, import the `client` fixture from conftest. Example:
```python
import httpx


class TestMyFeature:
    async def test_something(self, client: httpx.AsyncClient) -> None:
        resp = await client.get("/api/users")
        assert resp.status_code == 200
```
