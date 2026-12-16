# Hướng dẫn chạy Tests

> 🌐 Language / Ngôn ngữ: [English](TESTING.md) | **Tiếng Việt**

CI kiểm thử Python 3.11 và 3.12; smoke test Docker chạy sau khi cả hai job kiểm tra chất lượng thành công. Báo cáo độ bao phủ HTML có trong artifact của CI.

## Cài đặt thư viện

```bash
pip install -e ".[dev]"
```

`pytest-cov`, `ruff`, và `mypy` đã bao gồm trong dev dependencies — coverage chạy tự động mỗi lần `pytest`.

## Kiểm tra chất lượng

Chạy các lệnh sau trước khi push:

```bash
ruff check .           # Kiểm tra lint
ruff format --check .  # Kiểm tra format
mypy app scripts       # Kiểm tra kiểu
pytest -v              # Tests + coverage
```

## Chạy tất cả tests + coverage

```bash
pytest -v
```

Mỗi lần chạy sẽ tự động in statement coverage và branch coverage ở cuối terminal; bộ kiểm thử đầy đủ yêu cầu 100% độ bao phủ câu lệnh và nhánh trong phạm vi ứng dụng được cấu hình.

## Chạy tests theo file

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

## Chạy tests theo class hoặc method

```bash
pytest tests/test_resources.py::TestCreatePost --no-cov -v
pytest tests/test_resources.py::TestCreatePost::test_create_post --no-cov -v
```

## Chạy tests với coverage

Coverage chạy **tự động** nhờ config trong `pyproject.toml`:

```toml
[tool.pytest.ini_options]
addopts = "--cov=app --cov-branch --cov-report=term-missing"
```

Chỉ cần:

```bash
pytest -v
```

Nếu muốn tắt coverage tạm thời:

```bash
pytest -v --no-cov
```

Tạo HTML report:

```bash
pytest --cov-report=html -v
# Kết quả trong thư mục htmlcov/
```

## Kiến trúc kiểm thử

### Fixtures (`tests/conftest.py`)

| Fixture | Mô tả |
|---------|-------|
| `test_engine` | Tạo một tệp SQLite tạm cho mỗi bài để các phiên có kết nối riêng |
| `test_db` | AsyncSession từ test_engine |
| `seed_test_data` | Insert dữ liệu mẫu: 3 users, 5 posts, 5 comments, 2 albums, 5 photos, 5 todos, 3 settings |
| `test_app` | FastAPI test app với DB override, không dùng lifespan, include 5 routers (public, admin, health, info, resources) |
| `client` | `httpx.AsyncClient` kết nối test_app qua ASGI transport |

### Tệp kiểm thử (528 bài)

| File | Nội dung |
|------|----------|
| `test_resources.py` | List, Get, Create, Update (PUT/PATCH), Delete, Nested routes, Filtering, Pagination, Search, Sort, 404 |
| `test_resources_extended.py` | Extended CRUD: tất cả resource types, edge cases, xử lý lỗi |
| `test_admin.py` | Truy cập trái phép, danh sách settings có xác thực, mask sensitive key, PATCH setting, reset database |
| `test_admin_extended.py` | Extended admin: cập nhật settings, reset database, mask settings, helper functions, Redis/rate limit updates |
| `test_admin_key.py` | Script `set_admin_key`: validate secret, cảnh báo, prompt tùy chọn, cập nhật env file |
| `test_auth_extended.py` | Auth cache (get/set/reset), kiểm tra admin auth, token validation |
| `test_config.py` | Container bootstrap settings: cờ seed demo và timeout mặc định/ghi đè |
| `test_container_config.py` | Dockerfile, cờ seed opt-in của entrypoint, smoke script contract |
| `test_health.py` | Health check, Redis status, danh sách tables, rate limit config, Info endpoints |
| `test_main.py` | App metadata, OpenAPI request bodies, lifespan, powered-by middleware, print banner, persisted settings |
| `test_public.py` | Favicon routes (`.ico` và `.png`) |
| `test_rate_limiter.py` | Rate limit headers, exempt routes (`/health`), non-exempt routes |
| `test_rate_limiter_extended.py` | Extended rate limiter: IP normalization, CIDR match, circuit breaker, in-memory fallback, client IP extraction |
| `test_redis_client.py` | Redis client: connect, ping, eval, quit, reconnect, connected property |
| `test_request_logging.py` | Nhật ký HTTP JSON, trạng thái, loại bỏ query/header/body, cờ tắt và ngoại lệ |
| `test_schemas.py` | Pydantic schema validation cho tất cả models |
| `test_scripts.py` | Developer scripts, dependency contracts, lệnh startup seed có giới hạn |
| `test_services.py` | Seed data, seed settings, runtime config, database lifecycle |

### Lưu ý về giới hạn tần suất

- Bộ nhớ fallback (in-memory) là **per-process** — không đồng bộ giữa các workers.
- **Redis là bắt buộc nếu cần global rate limits** khi chạy nhiều workers hoặc processes.
- Phương thức `_InMemoryStore.increment()` dùng `asyncio.Lock` để đảm bảo atomic increments khi có concurrent requests.

### Điểm cần lưu ý

- Fixture API tự quản lý các tệp SQLite tạm. Kiểm thử đơn vị có thể dùng SQLite trong bộ nhớ. Bộ kiểm thử không cần dịch vụ cơ sở dữ liệu hoặc Redis riêng.
- `pytest-asyncio` với `asyncio_mode = "auto"` — không cần `@pytest.mark.asyncio`
- DB seed data được reset tự động qua `test_engine` fixture
- Admin auth test dùng helper function `_set_admin_key_env()` để set env var `ADMIN_KEY=test-admin-key`
- Bộ kiểm thử có **528 bài**. Ngưỡng độ bao phủ là **100% câu lệnh và nhánh trong phạm vi app được cấu hình**. Dùng mã thoát của lệnh để xác nhận toàn bộ bài kiểm thử đã qua.

### Khởi động container

Bootstrap container được kiểm tra bằng test entrypoint của `test_container_config.py` (với `python` giả) cùng smoke test Docker:

- Production/mặc định (`SEED_DATA_ON_STARTUP=false`): entrypoint migrate schema và seed local settings; **không bao giờ** gọi seed dữ liệu demo từ xa.
- Demo (`SEED_DATA_ON_STARTUP=true`): entrypoint migrate, seed settings, rồi chạy `scripts.db_seed_startup` có giới hạn thời gian trước khi server khởi động; timeout hoặc provider lỗi làm container thất bại.
- Giá trị true hợp lệ: `1`, `true`, `TRUE`, `yes`, `YES`. Giá trị false hợp lệ: `0`, `false`, `FALSE`, `no`, `NO`, rỗng/không đặt. Bất kỳ giá trị khác thoát với mã `2`.
- Dữ liệu mẫu cũng có thể được nạp tường minh bằng `./scripts/run.sh db:seed` như một lệnh bảo trì.

## Xử lý sự cố

**Tests fail với "database is locked"**
→ Kiểm tra transaction đã commit hoặc rollback và session đã đóng. SQLite tuần tự hóa các thao tác ghi; dùng fixture cơ sở dữ liệu tạm riêng cho từng test và tránh chia sẻ tệp DB có thể ghi giữa các lần chạy đồng thời.

**Import error**
→ Chạy từ root project: `cd /path/to/Python-JSON-API-Server && pytest -v`

**Muốn thêm test mới**
→ Tạo file `tests/test_<name>.py`, import `client` fixture từ conftest. Ví dụ:
```python
import httpx


class TestMyFeature:
    async def test_something(self, client: httpx.AsyncClient) -> None:
        resp = await client.get("/api/users")
        assert resp.status_code == 200
```
