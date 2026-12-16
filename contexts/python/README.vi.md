# Python JSON API Server

[![Python 3.11+](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](https://www.python.org/)
[![CI](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/ci.yml/badge.svg)](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/ci.yml)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Release](https://img.shields.io/github/v/release/dangkhoa2016/Python-JSON-API-Server)](https://github.com/dangkhoa2016/Python-JSON-API-Server/releases/tag/v1.0.0)
[![GHCR](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/publish-docker-images.yml/badge.svg)](https://github.com/dangkhoa2016/Python-JSON-API-Server/actions/workflows/publish-docker-images.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 🌐 Language / Ngôn ngữ: [English](README.md) | **Tiếng Việt**

REST API bất đồng bộ, có thể tự triển khai, dành cho phát triển frontend, xây dựng nguyên mẫu, kiểm thử tích hợp API và nghiên cứu kỹ thuật backend. Dự án sử dụng **FastAPI**, **SQLAlchemy** bất đồng bộ, SQLite và Redis tùy chọn để cung cấp CRUD có lưu trữ bền vững, truy vấn linh hoạt, quản trị cấu hình, giới hạn tần suất truy cập và nhật ký HTTP có cấu trúc.

**Phạm vi sử dụng:** Các endpoint CRUD ghi dữ liệu không yêu cầu xác thực. Chỉ dùng dữ liệu giả lập hoặc không nhạy cảm; kiểm soát truy cập mạng trước khi mở ra ngoài máy cục bộ.

[Bắt đầu nhanh](#bắt-đầu-nhanh) · [Docker](#docker) · [Kiến trúc](#kiến-trúc) · [API](#api-endpoints) · [Cấu hình](#cấu-hình) · [Nhật ký HTTP](#nhật-ký-http) · [Kiểm thử](#kiểm-thử) · [Tài liệu](#tài-liệu)

## Chọn phiên bản phù hợp

| Dự án | Stack | Giao diện | Phản hồi danh sách |
|---|---|---|---|
| [Node.js](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) | Node.js / SQLite | Không | JSON array |
| [Python](https://github.com/dangkhoa2016/Python-JSON-API-Server) | FastAPI / SQLite | Swagger / ReDoc | JSON array |
| [Dashboard UI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI) | Hono / SQLite | Vue 3 | `{ data, total }` |

## Điểm nổi bật

- **FastAPI + async SQLAlchemy** — Nền tảng Python bất đồng bộ với schema Pydantic có kiểm tra kiểu và tài liệu OpenAPI tự động.
- **Rate limiting đa tầng** — Hai tầng dự phòng: Redis (Lua nguyên tử) → in-memory (LRU, 10k mục). Circuit breaker, xác định IP máy khách qua proxy tin cậy theo CIDR, và thời gian chặn tăng dần.
- **Docker sẵn sàng** — Multi-stage build, **user không phải root**, tự động setup DB khi khởi động, file `.env` bị loại trừ. Dữ liệu SQLite được lưu trữ trong Docker volume.
- **Cấu hình runtime** — Cập nhật cài đặt rate-limit và Redis qua admin API và lưu vào cơ sở dữ liệu; có hiệu lực ngay trong worker xử lý yêu cầu. Các worker khác cần nạp lại cấu hình.
- **Xác thực quản trị** — Mật khẩu admin được hash bằng argon2, kết quả được cache 5s TTL và 1k mục LRU. Body request CRUD giới hạn 1 MB.
- **Nhật ký HTTP có cấu trúc** — Bản ghi JSON ra stdout cho phương thức, đường dẫn, trạng thái và thời gian xử lý.
- **Xóa cascade** — Xóa user sẽ xóa posts, albums, và todos. Xóa post sẽ xóa comments. Xóa album sẽ xóa photos.

## Bắt đầu nhanh

Yêu cầu Python từ 3.11; CI kiểm thử 3.11 và 3.12, image Docker dùng 3.11. Redis là tùy chọn.

```bash
git clone https://github.com/dangkhoa2016/Python-JSON-API-Server.git
cd Python-JSON-API-Server
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
mkdir -p storage
uvicorn app.main:app --host 127.0.0.1 --port 3000 --no-access-log
```

Máy chủ tạo bảng và nạp cài đặt cục bộ khi khởi động. Với cơ sở dữ liệu mới, danh sách tài nguyên ban đầu trống. Để thử với dữ liệu mẫu, chạy `./scripts/run.sh db:setup` trước khi khởi động. Lệnh này tải dữ liệu từ JSONPlaceholder qua mạng.

Các lệnh máy chủ trong `scripts/run.sh` lắng nghe trên `0.0.0.0`. Với thử nghiệm cục bộ, dùng lệnh Uvicorn ở trên.

Mở terminal thứ hai để kiểm tra trạng thái hoặc xem [Swagger UI](http://localhost:3000/docs). Swagger có ví dụ JSON body cho POST, PUT và PATCH của sáu tài nguyên. Chọn bảng và ví dụ tương ứng; với bản ghi liên quan, dùng ID cha có sẵn. Xem [ví dụ curl](#ví-dụ) để thử CRUD trên database demo.

```bash
curl --retry 10 --retry-connrefused -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/api/posts
```

## Docker

### Tải image từ GHCR

```bash
IMAGE=ghcr.io/dangkhoa2016/python-json-api-server:latest
docker pull "$IMAGE"
```

Workflow xuất bản image cho Linux AMD64 và ARM64 khi `CI` qua kiểm thử trên `main`. Dùng tag `latest-<SHA ngắn>` để triển khai một commit cụ thể. Xem [ghi chú phát hành](https://github.com/dangkhoa2016/Python-JSON-API-Server/releases/tag/v1.0.0) để biết tham chiếu image đã xuất bản.

### Build từ mã nguồn

```bash
docker build -t python-json-api-server .
IMAGE=python-json-api-server
```

### Chạy container

```bash
docker run -d -p 127.0.0.1:3000:3000 -v json-api-python-data:/app/storage --name python-json-api-server "$IMAGE"
```

Entrypoint container chạy theo thứ tự cố định:

1. Migrate schema.
2. Seed local application settings.
3. Seed dữ liệu demo từ xa — chỉ khi `SEED_DATA_ON_STARTUP=true`.
4. Chạy lệnh khởi động server.

| Chế độ | `SEED_DATA_ON_STARTUP` | Kết quả |
|---|---:|---|
| Production/mặc định | `false` | Migrate và seed local settings; **không bao giờ** gọi provider dữ liệu mẫu bên ngoài. |
| Demo | `true` | Migrate, seed settings, rồi seed dữ liệu mẫu idempotent trước khi server khởi động. |

Bản deploy demo bật flag này sẽ **thất bại rõ ràng** nếu seed dữ liệu mẫu bị timeout hoặc provider lỗi — nó không bao giờ khởi động như một demo rỗng "thành công". Seed tùy chọn chạy trong một tổng thời gian timeout duy nhất là `SEED_TIMEOUT_SECONDS` (mặc định `60`).

#### Demo (có dữ liệu mẫu)

```bash
docker run -d -p 127.0.0.1:3000:3000 \
  -e SEED_DATA_ON_STARTUP=true \
  -e SEED_TIMEOUT_SECONDS=60 \
  -v json-api-python-demo-data:/app/storage \
  --name python-json-api-server-demo "$IMAGE"
```

Với các deployment tự quản lý dữ liệu, người vận hành có thể seed hoặc seed lại dữ liệu mẫu bằng `python -m scripts.db_seed` (hoặc `./scripts/run.sh db:seed`) — một lệnh bảo trì, không phải bước bắt buộc sau triển khai.

### Biến môi trường

Dùng file cấu hình riêng, không đưa thông tin bí mật vào Git. Các lệnh chạy container là lựa chọn thay thế; truyền cấu hình bằng `--env-file /path/to/server.env` khi cần. Dừng và xóa container cũ trước khi dùng lại tên/cổng (không xóa volume). Redis là tùy chọn. Nếu đã có Redis trên cùng Docker network, truyền `--network` tương ứng và cấu hình `REDIS_URL` hoặc `REDIS_HOST` tới hostname mà container phân giải được. Khi chạy từ mã nguồn, Redis cục bộ có thể dùng `REDIS_URL=redis://127.0.0.1:6379/0`. Xem [hướng dẫn cấu hình](docs/CONFIGURATION.vi.md).

### Lưu ý

- Container chạy với user `app` không phải root.
- File database được lưu trữ tại `/app/storage` (khai báo như `VOLUME`) — dữ liệu được **giữ lại qua các lần khởi động**. Khi seed demo được bật, seed tự động **bỏ qua** nếu dữ liệu resource đã tồn tại.
- File `.env` và `.env.*` bị **loại trừ** bởi `.dockerignore` và **không được copy** vào image.
- Entrypoint migrate schema và seed local settings, rồi seed dữ liệu demo từ xa chỉ khi `SEED_DATA_ON_STARTUP=true`.
- Container luôn lắng nghe trên port `3000` (hardcoded trong image). Biến môi trường `PORT` chỉ áp dụng khi chạy server bằng `./scripts/run.sh` bên ngoài Docker.

### Kiểm thử container

```bash
# Build và chạy với volume SQLite mới
./scripts/container_smoke.sh python-json-api-server:smoke
```

Mỗi lần chạy tạo container, volume và network riêng, kiểm tra `/health` (timeout 30 giây), rồi chỉ dọn tài nguyên do lần đó tạo. Script chạy bằng image ID đã build, không phụ thuộc vào tag có thể thay đổi khi chạy đồng thời.

## Kiến trúc

Middleware ghi nhật ký HTTP bao ngoài CORS, giới hạn tần suất và chuẩn hóa dấu gạch chéo cuối. Router quản trị dùng xác thực Bearer riêng; Redis chỉ phục vụ giới hạn tần suất.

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

## Công nghệ sử dụng

- **Python >= 3.11** — runtime
- **FastAPI** — web framework async
- **SQLAlchemy 2.0** (chế độ async) — ORM với async SQLite qua aiosqlite
- **aiosqlite** — driver SQLite async
- **Redis** (tùy chọn) — rate limiting qua Lua scripts
- **argon2-cffi** — băm khóa quản trị bằng Argon2
- **pydantic-settings** — cấu hình dựa trên environment
- **uvicorn** — ASGI server
- **pytest + httpx** — kiểm thử

## Scripts

`run.sh` cung cấp CLI thống nhất cho các lệnh database, server và kiểm thử.

```bash
./scripts/run.sh <command>
```

### Database

| Lệnh              | Mô tả                                           |
|--------------------|-------------------------------------------------|
| `db:setup`         | Chạy migrate + seed + seed-settings (setup đầy đủ) |
| `db:migrate`       | Tạo tất cả 7 bảng                               |
| `db:seed`          | Seed dữ liệu từ JSONPlaceholder                 |
| `db:seed-settings` | Seed cài đặt mặc định từ environment            |
| `db:set-admin-key` | Đặt/thay đổi `ADMIN_KEY` trong DB (ghi vào `.env` trong development) |

### Server

| Lệnh    | Mô tả                                              |
|---------|----------------------------------------------------|
| `start` | Khởi động uvicorn trên port `$PORT` (mặc định: 3000) |
| `prod`  | Khởi động chế độ production (2 workers, không reload) |
| `dev`   | Khởi động với auto-reload khi thay đổi code        |

### Kiểm thử

| Lệnh           | Mô tả                                              |
|-----------------|----------------------------------------------------|
| `test`          | Chạy tất cả tests                                  |
| `test:watch`    | Chạy tests ở chế độ watch                          |
| `test:coverage` | Chạy tests + tạo báo cáo HTML trong `htmlcov/`     |

```bash
./scripts/run.sh test              # chạy tất cả tests
./scripts/run.sh test --no-cov -k "test_"   # truyền thêm tham số cho pytest
./scripts/run.sh test:coverage     # tạo báo cáo coverage HTML
```

## Cấu hình

Sao chép [`.env.example`](.env.example) thành `.env` nếu cần tùy chỉnh Redis, đường dẫn SQLite hoặc khóa quản trị. Viết `TRUSTED_PROXIES` dưới dạng mảng JSON, ví dụ `["127.0.0.1","::1"]`. Xem [hướng dẫn cấu hình](docs/CONFIGURATION.vi.md) để biết các biến và thiết lập lưu trong cơ sở dữ liệu.

## API Endpoints

### Tài nguyên

| Phương thức | Đường dẫn                     | Mô tả                        |
|-------------|-------------------------------|------------------------------|
| `GET`       | `/api/users`                  | Liệt kê users (phân trang)         |
| `GET`       | `/api/users/:id`              | Lấy user theo ID             |
| `GET`       | `/api/users/:id/posts`        | Posts của user                |
| `GET`       | `/api/users/:id/albums`       | Albums của user               |
| `GET`       | `/api/users/:id/todos`        | Todos của user                |
| `GET`       | `/api/posts`                  | Liệt kê posts (phân trang)         |
| `GET`       | `/api/posts/:id`              | Lấy post theo ID             |
| `GET`       | `/api/posts/:id/comments`     | Comments trên post            |
| `GET`       | `/api/comments`               | Liệt kê comments (phân trang)      |
| `GET`       | `/api/albums`                 | Liệt kê albums (phân trang)        |
| `GET`       | `/api/albums/:id/photos`      | Photos trong album            |
| `GET`       | `/api/photos`                 | Liệt kê photos (phân trang)        |
| `GET`       | `/api/todos`                  | Liệt kê todos (phân trang)         |
| `POST`      | `/api/:table`                 | Tạo resource mới             |
| `PUT`       | `/api/:table/:id`             | Thay thế toàn bộ resource    |
| `PATCH`     | `/api/:table/:id`             | Cập nhật một phần            |
| `DELETE`    | `/api/:table/:id`             | Xóa resource                 |

> **Xóa cascade**: Xóa `user` sẽ xóa `posts`, `albums`, và `todos`. Xóa `post` sẽ xóa `comments`. Xóa `album` sẽ xóa `photos`.

> **Body contract**: Tất cả request `POST`, `PUT`, và `PATCH` phải có body là JSON object. Body không phải object (`null`, array, string, number, empty) bị từ chối với `400 Bad Request`. `POST` tạo resource mới (các trường thiếu sẽ dùng giá trị mặc định). `PUT` thực hiện thay thế toàn bộ — tất cả trường được ghi từ request body, các trường không được chỉ định sẽ được đặt về giá trị mặc định. `PATCH` thực hiện cập nhật một phần — chỉ các trường được chỉ định mới thay đổi.

> **Lưu ý**: Bảng `settings` **không** được expose qua các endpoint CRUD generic — `GET /api/settings` trả về `404`. Chỉ có thể truy cập qua admin API (`GET /api/admin/settings`, `PATCH /api/admin/settings/:key`).

> **Lưu ý**: Các endpoint ghi (`POST`, `PUT`, `PATCH`, `DELETE`) cố ý để mở — bất kỳ ai cũng có thể tạo, ghi đè, hoặc xóa resource, mô phỏng theo semantics của JSONPlaceholder. SQLite lưu thay đổi qua các lần khởi động khi giữ tệp hoặc volume. Quản trị viên có thể đặt lại dữ liệu mẫu qua `POST /api/admin/reset-database`.

### Lọc query string & Phân trang

Các ví dụ dùng ID mẫu giả định đã nạp dữ liệu demo; điều chỉnh ID theo dữ liệu thực tế.

```bash
# Lọc posts theo userId
curl -fsS 'http://localhost:3000/api/posts?userId=1'

# Lọc todos theo userId và trạng thái completed
curl -fsS 'http://localhost:3000/api/todos?userId=1&completed=false'

# Lọc comments theo postId
curl -fsS 'http://localhost:3000/api/comments?postId=1'
```

Các cột có thể lọc thay đổi theo bảng (ví dụ: `title`, `email`, `username`). Trường `completed` chấp nhận chuỗi `true`/`false`.

### Phân trang

| Tham số   | Mô tả                                          | Ví dụ                       |
|-----------|------------------------------------------------|------------------------------|
| `_page`   | Số trang (bắt đầu từ 1), dùng với `_limit`    | `?_page=1&_limit=10`        |
| `_limit`  | Số mục mỗi trang (mặc định: `DEFAULT_PAGE_SIZE`) | `?_page=2&_limit=5`        |
| `_start`  | Chỉ số offset để slicing                       | `?_start=10&_end=20`        |
| `_end`    | Chỉ số kết thúc (exclusive) để slicing         | `?_start=0&_end=5`          |

Danh sách tài nguyên dùng `DEFAULT_PAGE_SIZE` (10) theo mặc định và bị giới hạn bởi `MAX_PAGE_SIZE` (100), kể cả truy vấn chỉ có offset. Khoảng đảo ngược trả HTTP 400. Endpoint lồng nhau luôn áp dụng ID của tài nguyên cha. Danh sách trả về mảng JSON, không phải object chứa data/total.

### Tìm kiếm

Tìm kiếm trên các cột text bằng tham số `q`. Các cột có thể tìm kiếm thay đổi theo bảng:

| Bảng       | Các cột có thể tìm kiếm                   |
|------------|-------------------------------------------|
| `users`    | `name`, `username`, `email`               |
| `posts`    | `title`, `body`                           |
| `comments` | `name`, `email`, `body`                   |
| `albums`   | `title`                                   |
| `photos`   | `title`                                   |
| `todos`    | `title`                                   |

```bash
# Tìm posts theo title hoặc body
curl -fsS 'http://localhost:3000/api/posts?q=first'

# Kết hợp tìm kiếm với lọc
curl -fsS 'http://localhost:3000/api/posts?q=Post&userId=1'

# Tìm todos
curl -fsS 'http://localhost:3000/api/todos?q=groceries'
```

### Sắp xếp

| Tham số   | Giá trị         | Mô tả                                |
|-----------|----------------|--------------------------------------|
| `_sort`   | tên cột        | Cột để sắp xếp                      |
| `_order`  | `asc` / `desc` | Hướng sắp xếp (mặc định: `asc`)     |

```bash
# Sắp xếp posts theo title tăng dần
curl -fsS 'http://localhost:3000/api/posts?_sort=title&_order=asc'

# Sắp xếp posts theo title giảm dần
curl -fsS 'http://localhost:3000/api/posts?_sort=title&_order=desc'

# Kết hợp sắp xếp với phân trang
curl -fsS 'http://localhost:3000/api/posts?_sort=id&_order=desc&_limit=2'
```

### System Endpoints

| Đường dẫn                         | Mô tả                                |
|-----------------------------------|--------------------------------------|
| `GET /`                           | Thông tin API với các endpoint có sẵn |
| `GET /api`                        | Thông tin API (giống trên)           |
| `GET /health`                     | Trạng thái server (DB, Redis, bảng, cài đặt rate limit) |
| `GET /api/health`                 | Giống trên                           |
| `GET /docs`                       | Tài liệu API tương tác (Swagger UI)  |
| `GET /redoc`                      | Tài liệu API ReDoc                    |
| `GET /openapi.json`               | OpenAPI schema                        |
| `GET /favicon.ico`                | Favicon (không trong OpenAPI schema) |
| `GET /favicon.png`                | Favicon PNG (không trong OpenAPI schema) |
| `GET /api/admin/settings`         | Liệt kê tất cả settings (cần xác thực) |
| `PATCH /api/admin/settings/:key`  | Cập nhật giá trị setting — thay đổi rate-limit và Redis có hiệu lực trong worker xử lý (cần xác thực) |
| `POST /api/admin/reset-database`  | Xóa dữ liệu bảng và seed lại từ JSONPlaceholder (cần xác thực) |

### Admin API

Endpoint quản trị yêu cầu Bearer token được xác minh với khóa đã lưu; biến môi trường `ADMIN_KEY` phải khác rỗng để bật API quản trị. Cấu hình được lưu trong cơ sở dữ liệu.

```bash
read -rsp 'Admin key: ' ADMIN_TOKEN; echo

# Liệt kê tất cả settings
curl http://localhost:3000/api/admin/settings \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# Cập nhật một setting
curl -X PATCH http://localhost:3000/api/admin/settings/RATE_LIMIT_MAX \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"value": "120"}'

unset ADMIN_TOKEN
```

**Đặt lại dữ liệu (tùy chọn, phá hủy dữ liệu):** chỉ chạy khối sau trên instance demo cục bộ có thể xóa dữ liệu. Lệnh xóa dữ liệu tài nguyên và tải lại dữ liệu mẫu từ bên ngoài.

```bash
read -rsp 'Admin key: ' ADMIN_TOKEN; echo
# Chỉ dành cho demo cục bộ có thể xóa dữ liệu: đặt lại database
curl -X POST http://localhost:3000/api/admin/reset-database \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"confirm": true}'
unset ADMIN_TOKEN
```

`ADMIN_KEY` được hash bằng **argon2** trước khi lưu. Khi cập nhật mật khẩu qua `PATCH /api/admin/settings/ADMIN_KEY`, giá trị mới tự động được hash. Cơ sở dữ liệu lưu hash Argon2, không lưu khóa admin dạng rõ. Cần bảo vệ biến môi trường và tệp .env trong development vì CLI có thể ghi khóa khởi tạo dạng rõ vào đó. Bộ nhớ đệm xác thực cũng giữ token trong bộ nhớ tiến trình.

**Khởi tạo / thay đổi `ADMIN_KEY`:** Xác thực admin có hai thành phần phối hợp — biến môi trường `ADMIN_KEY` (hoặc file `.env` trong development) đóng vai trò công tắc tổng (admin API bị tắt khi biến này rỗng), và bảng **`settings`** lưu credential đã hash argon2 mà các Bearer token được xác minh dựa trên. Ở lần khởi động đầu tiên với database mới, quá trình seed settings sao chép giá trị từ environment (đã hash) vào bảng đó.

Do đó, server khởi động với `ADMIN_KEY` rỗng sẽ bị khóa khỏi admin API — kể cả sau khi seed, vì seed chỉ ghi lại những gì environment cung cấp. Để đặt hoặc thay đổi khóa mà không xóa cơ sở dữ liệu, nhập khóa tương tác không hiển thị trên màn hình (tránh truyền khóa thật qua tham số dòng lệnh):

```bash
./scripts/run.sh db:set-admin-key
```

Lệnh này hash giá trị và upsert vào bảng `settings`. Trong development, lệnh cũng ghi `ADMIN_KEY` vào `.env` để cổng xác thực hoạt động ở lần khởi động sau — hãy khởi động lại server sau khi chạy. Key phải khác rỗng và không chứa khoảng trắng; lệnh in cảnh báo nếu key ngắn hơn 12 ký tự. Trong môi trường không phải development, CLI chỉ cập nhật database — hãy tự đặt biến môi trường `ADMIN_KEY`.

**Cập nhật cấu hình runtime**: Khi PATCH cài đặt rate-limit (`RATE_LIMIT_ENABLED`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`), cài đặt logging hoặc phân trang (`DEBUG_SQL`, `DEFAULT_PAGE_SIZE`), hoặc cài đặt kết nối Redis (`REDIS_HOST`, `REDIS_PORT`, `REDIS_DB`, `REDIS_PASSWORD`, `REDIS_URL`), máy chủ lưu thay đổi và áp dụng ngay trong worker xử lý yêu cầu. Khởi động lại các worker còn lại để nạp cấu hình đã lưu. Bộ đếm Redis dùng chung không đồng bộ cấu hình giữa các worker.

Kết quả xác thực argon2 được **cache trong memory 5 giây** mỗi token, tránh việc hash lặp lại trong các request admin liên tiếp. Khi có lỗi, kết quả cũng được cache là invalid — từ chối xác thực khi có ngoại lệ. Bộ nhớ đệm giảm chi phí xác minh lặp lại, không bảo đảm loại bỏ kênh rò rỉ thông tin.

---

Hai bản Node.js và Python dùng chung hợp đồng tài nguyên: JSON object đúng kiểu trường khai báo, phân trang có giới hạn, xóa cascade nhiều cấp và mã HTTP tương ứng. Cấu trúc JSON lỗi và tài liệu riêng theo framework vẫn khác nhau. Cấu hình proxy đáng tin cậy bằng `TRUSTED_PROXIES` (mảng JSON IP/CIDR); mặc định chỉ tin loopback. Request trong thời gian bị chặn không kéo dài lần chặn hiện tại.

## Response Headers

Response bao gồm header CORS và rate-limit:

```
Access-Control-Allow-Origin: *                 ← chỉ có khi request mang header Origin (trình duyệt/CORS)
X-RateLimit-Limit:     100                     ← theo phương thức: 100 (GET/HEAD), 50 (POST/PUT/PATCH), 33 (DELETE)
X-RateLimit-Remaining: 99
X-RateLimit-Reset:     <giây epoch>            ← Unix timestamp tuyệt đối của thời điểm hết cửa sổ/chặn
X-RateLimit-Store:     redis                   ← "redis" hoặc "memory"
```

Header `X-RateLimit-*` chỉ được gửi khi rate limiting được bật, request đi vào route bị giới hạn (không phải `/health`, `/api/health`, hay `/favicon.ico`), và xác định được IP client.

Khi vượt quá rate limit, response `429 Too Many Requests` được trả về kèm header `Retry-After`:

```
X-RateLimit-Limit:     100
X-RateLimit-Remaining: 0
X-RateLimit-Reset:     <giây epoch>            ← Unix timestamp tuyệt đối khi hết thời gian chặn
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

> **Lưu ý đa worker:** store rate-limit trong bộ nhớ là riêng cho từng tiến trình. Khi chạy nhiều uvicorn worker (`./scripts/run.sh prod`, dùng 2 worker), số đếm không được chia sẻ giữa các worker. Để có giới hạn toàn cục nhất quán, hãy trỏ `REDIS_URL` (hoặc `REDIS_HOST`/`REDIS_PORT`) tới một instance Redis dùng chung.

---

## Ví dụ

Ví dụ sau chỉ dùng trên instance demo cục bộ riêng đã nạp dữ liệu mẫu (cần user ID 1 và jq). Các thao tác sửa/xóa chỉ dùng ID của post vừa tạo.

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

- **7 bảng:** `users`, `posts`, `comments`, `albums`, `photos`, `todos`, `settings`
- **Chế độ WAL** cho hiệu suất đọc đồng thời tốt hơn
- **Ràng buộc khóa ngoại** được thực thi qua `PRAGMA foreign_keys=ON`
- **Dữ liệu mẫu** (số lượng điển hình; dữ liệu thực tế có thể thay đổi) được tải từ [JSONPlaceholder](https://jsonplaceholder.typicode.com) khi chạy lệnh nạp dữ liệu hoặc bật chế độ demo cho container:
  - 10 users (`address` và `company` được lưu dạng JSON, parse khi đọc)
  - 100 posts
  - 500 comments
  - 100 albums
  - 5000 photos
  - 200 todos
- 14 cấu hình lưu bền vững (tách khỏi dữ liệu mẫu)

## Nhật ký HTTP

Mặc định middleware ASGI ghi một bản ghi JSON ra stdout khi xử lý HTTP kết thúc, với thời gian tính bằng mili giây (không phải độ trễ mạng đầu cuối). Nếu xảy ra ngoại lệ trước khi bắt đầu response, trạng thái mặc định là 500.

```json
{"event":"http_request","method":"GET","path":"/api/users","status":200,"duration_ms":3.21}
```

Bản ghi này không chứa query string, header hoặc body; không đặt dữ liệu bí mật trong pathname. Đây không phải cơ chế che thông tin nhạy cảm cho mọi nhật ký. `HTTP_LOG_ENABLED=false` tắt nhật ký HTTP tại lúc khởi động; cần khởi động lại để thay đổi. Cờ này không nằm trong bảng settings và khác với `DEBUG_SQL`. Các lệnh Uvicorn đi kèm tắt access log mặc định; khi chạy thủ công, dùng `--no-access-log`.

## Kiểm thử

Bộ kiểm thử gồm **528 bài**, với ngưỡng **100% độ bao phủ câu lệnh và nhánh trong phạm vi ứng dụng được cấu hình**. CI chạy Python 3.11/3.12 và smoke test Docker.

Sử dụng **pytest** với **pytest-asyncio** để hỗ trợ async testing và **httpx** cho HTTP client testing.

```bash
./scripts/run.sh test              # Chạy tất cả tests (hiện coverage qua pyproject.toml addopts)
./scripts/run.sh test -v           # Output chi tiết
./scripts/run.sh test --no-cov -k "test_"   # Chạy tests cụ thể
./scripts/run.sh test:coverage     # Tạo báo cáo HTML coverage trong htmlcov/
```

Xem [hướng dẫn kiểm thử](docs/TESTING.vi.md) để biết cách chạy từng nhóm, các kiểm tra CI và cách đọc báo cáo độ bao phủ.

### Kiểm thử HTTP rate limit

Chỉ chạy trên instance thử nghiệm local riêng, database mới, một worker và không có request đồng thời. Khởi động với `RATE_LIMIT_ENABLED=true`, `RATE_LIMIT_MAX=6`, `RATE_LIMIT_WINDOW_MS=60000`. Cần Bash, curl và jq.

```bash
BASE_URL=http://127.0.0.1:3000 MAX_REQUESTS=6 bash manual/rate-limit.sh
```

Script kiểm tra HTTP 200/429, bộ đếm, headers, Retry-After và health endpoint. Dùng `EXPECTED_STORE=redis` khi Redis được cấu hình; mặc định là memory. Trên mỗi instance mới, `MODE=method METHOD=POST` (hoặc HEAD/GET/PUT/PATCH/DELETE) kiểm tra giới hạn theo method. `MODE=disabled` cần instance khởi động với limiter tắt. `MODE=runtime` cần instance mới với limiter tắt, khóa/mật khẩu admin qua biến `ADMIN_KEY`; chế độ này cập nhật cấu hình trên instance thử nghiệm. `WAIT_FOR_RECOVERY=true` kiểm tra phục hồi sau thời gian block thực tế; mặc định bỏ qua bước chờ. Lỗi trả exit code khác 0. Không chạy trên server dùng chung hoặc dữ liệu thật.

## Tài liệu

- [Cấu hình](docs/CONFIGURATION.vi.md)
- [Kiểm thử](docs/TESTING.vi.md)
- [Đóng góp](.github/CONTRIBUTING.vi.md)
- [OpenAPI cục bộ](http://localhost:3000/docs)

## Dự án liên quan

- [Node.js JSON API Server](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) — API REST viết bằng JavaScript, dùng thư viện chuẩn của Node.js, SQLite và Redis client tự triển khai.
- [JSON API Server With Dashboard UI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI) — Ứng dụng TypeScript có dashboard Vue cùng API REST và tRPC.

## Tài liệu triển khai

- [Hướng dẫn triển khai Modal](docs/DEPLOYMENT-ON-MODAL.COM.vi.md)

## Giấy phép

[MIT](LICENSE). Xem [ghi công tài nguyên đồ họa](public/license.md) cho favicon của bên thứ ba; giấy phép MIT của mã nguồn không thay thế điều khoản của tài nguyên này.

### Cấu hình runtime độc lập hosting

Đặt `SEED_API_BASE_URL` để chọn nguồn seed tương thích (mặc định `https://jsonplaceholder.typicode.com`; không có dấu gạch chéo cuối). Sáu resource phải trả về mảng JSON có trường và khóa ngoại tương thích. Đổi URL không thay thế database hiện có.

Đặt `HEADER_ADMIN_AUTHENTICATION` để chọn tên header quản trị khi khởi động (mặc định `Authorization`). `Authorization` dùng `Bearer <token>`; header tùy chỉnh như `X-Auth-Token` hoặc `Master-Admin-Token` dùng credential ứng dụng dạng raw. Header tùy chỉnh không fallback sang header khác. Khởi động lại tiến trình sau khi đổi biến môi trường; không cần rebuild image hay migration. Hosting gateway phải chuyển tiếp header đã chọn.

### Redis và proxy khi triển khai

Docker khởi động Redis cục bộ theo mặc định khi không có cấu hình kết nối Redis bên ngoài. Redis chỉ lắng nghe trên loopback; không lưu counter xuống đĩa. Counter có thể bắt đầu lại khi container được thay thế. Đặt `LOCAL_REDIS_ENABLED=false` để quản lý Redis bên ngoài; giữ cấu hình kết nối hiện hữu. Không coi memory fallback là Redis đang hoạt động: kiểm tra `X-RateLimit-Store` trên request có rate limit.

Cấu hình `TRUSTED_PROXIES` theo các IP/CIDR proxy thực tế được tin cậy. Không cần Cloudflare hoặc một reverse proxy cụ thể; request trực tiếp sử dụng IP của kết nối. Chỉ tin forwarded headers từ chuỗi proxy đã xác thực và chuẩn hóa headers. Không dùng trust-all CIDR.

Deployment Modal đặt `HEADER_ADMIN_AUTHENTICATION=Master-Admin-Token` để tách header quản trị khỏi xác thực hạ tầng. Gửi admin key trực tiếp trong header này, không có tiền tố Bearer. Public CRUD không cần authentication.
