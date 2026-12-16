# JSON API Server With Dashboard UI

[![Node 22.x](https://img.shields.io/badge/Node-22.x-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Node 24.x](https://img.shields.io/badge/Node-24.x-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Node 26.x](https://img.shields.io/badge/Node-26.x-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![CI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI/actions/workflows/ci.yml/badge.svg)](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 🌐 Language / Ngôn ngữ: [English](README.md) | **Tiếng Việt**

Một ứng dụng CRUD full-stack lấy cảm hứng từ [json-server](https://github.com/typicode/json-server), cung cấp cả **REST API** và **tRPC API** trên nền SQLite, kèm **giao diện Vue 3** để quản lý 6 loại tài nguyên: users, posts, comments, albums, photos, và todos.

**Phạm vi xác thực:** Phiên admin chỉ bảo vệ thao tác quản trị. Các endpoint ghi tài nguyên qua REST và tRPC không cần phiên đăng nhập. Chỉ dùng dữ liệu demo không nhạy cảm và kiểm soát truy cập mạng.

![Tổng quan dashboard với trạng thái dịch vụ, số lượng tài nguyên và các endpoint API](docs/images/dashboard.png)

---

## Chọn phiên bản phù hợp

| Dự án | Stack | Giao diện | Phản hồi danh sách |
|---|---|---|---|
| [Node.js](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) | Node.js / SQLite | Không | JSON array |
| [Python](https://github.com/dangkhoa2016/Python-JSON-API-Server) | FastAPI / SQLite | Swagger / ReDoc | JSON array |
| [Dashboard UI](https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI) | Hono / SQLite | Vue 3 | `{ data, total }` |

## Bắt đầu nhanh

Dùng Node.js 22.22.2+ (22.x), 24.15.0+ (24.x) hoặc 26+ và Yarn 4.18.0 theo `packageManager`. Bật Corepack nếu đã cài, hoặc cài Corepack trước khi dùng Yarn.

```bash
git clone https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI.git
cd JSON-API-Server-With-Dashboard-UI
command -v corepack >/dev/null || npm install --global corepack
corepack enable
yarn install --immutable
cp .env.example .env
```

Sửa các giá trị sau trong `.env` và chọn bí mật riêng cho phiên đăng nhập và tài khoản quản trị.

```dotenv
APP_SECRET=replace-with-a-long-random-value
DATABASE_URL=file:./local.db
ADMIN_USERNAME=admin
ADMIN_PASSWORD=replace-with-your-own-password
CORS_ORIGINS=http://localhost:3000
```

```bash
yarn db:migrate
yarn db:seed
yarn db:seed:settings
yarn db:seed:admin
yarn dev
```

Lệnh `db:seed` cần truy cập JSONPlaceholder để nạp dữ liệu mẫu. Bỏ qua lệnh này khi muốn bắt đầu với danh sách trống.

Mở [dashboard](http://localhost:3000) và dùng tài khoản trong `.env` để đăng nhập. Kiểm tra API trong terminal thứ hai.

```bash
curl -fsS http://localhost:3000/api/health
curl -fsS 'http://localhost:3000/api/posts?_page=1&_limit=3'
```

## Điểm nổi bật

- **Dashboard Vue 3** — Giao diện responsive, chế độ sáng/tối, quản lý tài nguyên và cài đặt quản trị.
- **Hai mặt API, dùng chung logic tài nguyên** — REST (`/api/:resource`) và tRPC (`trpc.json.*`) dùng chung resource handlers và database, với cơ chế validation và contract phản hồi riêng.
- **API và Dashboard có kiểu dữ liệu** — TypeScript, tRPC và Zod hỗ trợ client calls có kiểu và validation request tại runtime.
- **Kiểm thử** — Vitest kiểm tra API, cơ sở dữ liệu và giao diện. Playwright kiểm tra luồng quản trị và tài nguyên trong trình duyệt.
- **Drizzle ORM với libSQL** — SQLite cục bộ là cấu hình lưu trữ đã được kiểm chứng. Triển khai libSQL từ xa cần xác minh tương thích riêng.
- **Giới hạn tần suất đa tầng với circuit breaker** — Lua script nguyên tử trên Redis, chặn tăng dần (5 phút → 20 phút → 1 giờ), dự phòng bằng bộ nhớ LRU (10.000 mục). Circuit breaker mở sau 3 lỗi Redis (30 giây); không gửi lại lệnh rate-limit đã lỗi. Chi phí theo phương thức: GET=1, POST/PUT/PATCH=2, DELETE=3.
- **Đóng gói Docker** — Build đa tầng, chạy với user không phải root, áp dụng migration còn thiếu và chuẩn bị cấu hình/tài khoản quản trị khi khởi động, dữ liệu mẫu tùy chọn và cấu hình qua biến môi trường.
- **Trải nghiệm phát triển chuyên nghiệp** — Husky pre-commit hooks, commitlint (conventional commits), lint-staged tự động định dạng code, GitHub Actions CI ma trận trên Node 22/24/26, tự động kiểm tra coverage (80% câu lệnh, 75% nhánh, 80% hàm và 80% dòng), Dependabot cập nhật dependency, Playwright E2E browser tests, và sinh changelog.

---

## Công nghệ sử dụng

| Danh mục         | Công nghệ                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| Runtime          | Node.js 22.22.2+ (22.x), 24.15.0+ (24.x) hoặc 26+                                                                                        |
| Ngôn ngữ         | TypeScript 6                                                                                        |
| HTTP server      | [Hono](https://hono.dev/) + `@hono/node-server`                                                     |
| RPC an toàn kiểu | [tRPC](https://trpc.io/)                                                                            |
| ORM              | [Drizzle](https://orm.drizzle.team/) với libSQL / Turso                                             |
| Frontend         | [Vue 3](https://vuejs.org/), [Vite 8](https://vitejs.dev/), [Vue Router](https://router.vuejs.org/) |
| Async state      | [TanStack Vue Query](https://tanstack.com/query/latest) + `@trpc-vue-query/client`                  |
| Giao diện        | [Tailwind CSS 4](https://tailwindcss.com/), icon [Lucide](https://lucide.dev/)                      |
| Xác thực         | [Zod](https://zod.dev/)                                                                             |
| Cache            | Redis qua [ioredis](https://github.com/redis/ioredis)                                               |
| Bảo mật          | Argon2 qua `@node-rs/argon2`                                                                        |
| Kiểm thử         | [Vitest](https://vitest.dev/), `@vue/test-utils`, jsdom, [Playwright](https://playwright.dev/)      |
| CI               | GitHub Actions (ma trận: Node 22, 24, 26)                                                           |
| Lint / Format    | ESLint, Prettier, commitlint, Husky, lint-staged                                                    |

---

## Kiến trúc

Vue gọi tRPC qua Hono. Các route REST dùng chung resource handlers với tRPC và áp dụng validation riêng cho thao tác ghi REST. Xem [tài liệu kỹ thuật](docs/TECHNICAL.vi.md) để biết sơ đồ, cấu trúc thư mục và cách kết nối Redis.

Dashboard là ứng dụng full-stack độc lập; không thể thay backend bằng một trong hai API đồng hành chỉ bằng cách đổi URL.

## Biến môi trường

Tệp [`.env.example`](.env.example) liệt kê cấu hình phát triển. Production cần `APP_SECRET`, `DATABASE_URL` và `CORS_ORIGINS` tường minh. Khi chuẩn bị một cơ sở dữ liệu mới, đặt `ADMIN_USERNAME` và `ADMIN_PASSWORD`. Xem [bảng biến đầy đủ](docs/TECHNICAL.vi.md#biến-môi-trường).

## Scripts

| Script                  | Mô tả                                                 |
| ----------------------- | ----------------------------------------------------- |
| `yarn dev`              | Chạy Vite dev server (HMR cho cả frontend và backend) |
| `yarn build`            | Build frontend (Vite) + bundle server (esbuild)       |
| `yarn start`            | Chạy server production                                |
| `yarn test`             | Chạy tất cả tests                                     |
| `yarn test:watch`       | Chạy tests ở chế độ watch                             |
| `yarn test:coverage`    | Chạy tests với coverage (ngưỡng: 80/75/80/80)         |
| `yarn test:e2e`         | Chạy Playwright E2E browser tests                     |
| `yarn lint`             | ESLint                                                |
| `yarn format`           | Prettier                                              |
| `yarn check`            | vue-tsc kiểm tra kiểu                                 |
| `yarn db:generate`      | Sinh migration Drizzle                                |
| `yarn db:migrate`       | Áp dụng migration                                     |
| `yarn db:push`          | Đẩy schema trực tiếp (chỉ database thử nghiệm)                                  |
| `yarn db:prepare`       | Chạy seed scripts đã biên dịch (Docker entrypoint)    |
| `yarn db:seed`          | Nạp dữ liệu từ JSONPlaceholder                        |
| `yarn db:seed:settings` | Nạp bảng settings                                     |
| `yarn db:seed:admin`    | Nạp thông tin admin                                   |

---

## API Reference

### REST Endpoints

Danh sách qua REST trả về đối tượng JSON gồm `data` cho trang hiện tại và `total` cho tổng số mục khớp bộ lọc. Ví dụ sau dùng cơ sở dữ liệu đã nạp dữ liệu mẫu.

```bash
curl -fsS 'http://localhost:3000/api/todos?_page=1&_limit=1'
```

```json
{
  "data": [{"id": 1, "userId": 1, "title": "delectus aut autem", "completed": false}],
  "total": 200
}
```

| Method   | Path                 | Mô tả                                                            |
| -------- | -------------------- | ---------------------------------------------------------------- |
| `GET`    | `/api/:resource`     | Danh sách (`_page`, `_limit`, `_sort`, `_order`, `q`, `*field*`) |
| `GET`    | `/api/:resource/:id` | Lấy một mục                                                      |
| `POST`   | `/api/:resource`     | Tạo mới                                                          |
| `PUT`    | `/api/:resource/:id` | Thay thế bản ghi (trường bị bỏ qua thành null, riêng completed thành false)                                                 |
| `PATCH`  | `/api/:resource/:id` | Cập nhật một phần                                                |
| `DELETE` | `/api/:resource/:id` | Xóa                                                              |

Tài nguyên hỗ trợ: `users`, `posts`, `comments`, `albums`, `photos`, `todos`.

Request lấy danh sách mặc định dùng `DEFAULT_PAGE_SIZE=10` và tối đa `MAX_PAGE_SIZE=100`. Cả hai có thể cấu hình. Dashboard yêu cầu 25 mục mỗi trang; giữ giới hạn tối đa ít nhất 25 cho giao diện chuẩn. REST cũng hỗ trợ offset `_start` và `_end`. Khoảng phân trang không hợp lệ và body JSON không phải object trả HTTP 400; trường không xác định hoặc sai kiểu dữ liệu trả HTTP 422.

Các route lồng nhau: `/api/users/:id/posts`, `/api/users/:id/albums`, `/api/users/:id/todos`, `/api/posts/:id/comments` và `/api/albums/:id/photos`. Query khóa ngoại mâu thuẫn với tài nguyên cha trả danh sách rỗng.

Hai API độc lập trả mảng; API Dashboard giữ cấu trúc `{ data, total }`, cơ chế xác thực quản trị và contract tRPC riêng. REST PUT thay thế bản ghi; PATCH và tRPC update cập nhật từng phần. Xung đột khóa ngoại hoặc tính duy nhất trả 409; xóa bản ghi không tồn tại trả 404. Dashboard còn hỗ trợ sắp xếp nhiều cột phân tách bằng dấu phẩy và bộ lọc ký tự đại diện `*`; hai API độc lập hỗ trợ một cột sắp xếp và bộ lọc chính xác. Các khác biệt này có chủ đích; không thể thay thế trực tiếp các bản triển khai.

Ví dụ: với một todo đang tồn tại, gửi `PUT /api/todos/:id` với JSON `{"title":"New title"}` sẽ đặt `title` thành giá trị mới, `userId` thành `null` và `completed` thành `false`; ID không đổi. Nếu dùng PATCH với cùng JSON, các trường khác được giữ nguyên.

### tRPC Procedures (dưới `/api/trpc`)

Các truy vấn dùng `GET` và thao tác ghi dùng `POST`. Xem [các ví dụ tRPC](manual/README.vi.md) để biết cách mã hóa tham số trong yêu cầu HTTP.

```typescript
trpc.json.<resource>.list(input: { page?, limit?, sort?, order?, q?, filters? })
trpc.json.<resource>.getById(input: { id })
trpc.json.<resource>.create(input: { ...resourceFields })
trpc.json.<resource>.update(input: { id, data })
trpc.json.<resource>.delete(input: { id })
trpc.json.<resource>.count()
```

### Admin Endpoints

Gửi session token của ứng dụng nhận được khi đăng nhập qua `X-Dashboard-Session: <token>` hoặc, đối với client hiện có, `Authorization: Bearer <token>`. Khi có cả hai header, ứng dụng chỉ xác thực bằng `X-Dashboard-Session`; giá trị sai hoặc rỗng không chuyển sang Bearer.

| tRPC procedure             | Mô tả                                                       |
| -------------------------- | ----------------------------------------------------------- |
| `admin.auth.login`         | Đăng nhập với username / password                           |
| `admin.auth.verify`        | Xác minh phiên đăng nhập quản trị            |
| `admin.settings.list`      | Danh sách settings (admin) / settings công khai (non-admin) |
| `admin.settings.update`    | Cập nhật một setting                                        |
| `admin.data.seed`          | Nạp lại toàn bộ dữ liệu từ JSONPlaceholder                  |
| `admin.data.resetDatabase` | Xóa và nạp lại toàn bộ dữ liệu                              |

**REST quản trị** — xem [ví dụ curl](manual/rest/admin.sh) và [script tRPC](manual/trpc/admin.sh) và [hướng dẫn thủ công](manual/README.vi.md).

| Method | Endpoint | Mục đích |
| --- | --- | --- |
| POST | `/api/admin/auth/login` | Đăng nhập bằng username/password |
| GET | `/api/admin/settings` | Danh sách cài đặt (chỉ public nếu không xác thực) |
| GET | `/api/admin/settings/:key` | Đọc cài đặt theo key |
| PUT | `/api/admin/settings/:key` | Cập nhật cài đặt |
| POST | `/api/admin/settings/reset/:key` | Khôi phục cài đặt |
| POST | `/api/admin/data/seed` | Nạp dữ liệu mẫu |
| POST | `/api/admin/data/reset` | Xóa và nạp lại dữ liệu |

Khi không có phiên, API chỉ cho đọc cài đặt công khai. Cập nhật, đặt lại và nạp dữ liệu cần phiên admin hợp lệ. Chỉ chạy ví dụ seed và reset trên cơ sở dữ liệu demo dùng riêng.

Ví dụ đọc cài đặt với session đã nhận từ login (không ghi token thật vào mã nguồn):

```bash
curl -fsS -H "X-Dashboard-Session: $SESSION_TOKEN" http://localhost:3000/api/admin/settings
```

---

## Kiểm thử

```bash
# Chạy tất cả tests (không bao gồm E2E)
yarn test

# Tạo báo cáo độ bao phủ
yarn test:coverage

# Chế độ watch
yarn test:watch

# E2E browser tests
yarn test:e2e
```

Vitest kiểm tra API, cơ sở dữ liệu, script và giao diện. Playwright kiểm tra quản trị, CRUD, tìm kiếm, sắp xếp, phân trang và giao diện mobile. CI yêu cầu độ bao phủ lần lượt là 80% câu lệnh, 75% nhánh, 80% hàm và 80% dòng.

Backend tests dùng SQLite trong bộ nhớ (`:memory:`) và nạp dữ liệu tổng hợp mỗi test. Frontend tests giả lập tRPC calls, Vue Router, và Lucide icons để kiểm thử component độc lập. E2E tests khởi động toàn bộ ứng dụng qua Vite dev server và chạy trên trình duyệt thật.

Để chạy Playwright, cài Chromium bằng `yarn playwright install --with-deps chromium` và dùng cơ sở dữ liệu kiểm thử riêng theo [cấu hình E2E trong CI](.github/workflows/ci.yml). Dừng máy chủ phát triển ở cổng 3000 trước khi chạy bộ kiểm thử.

---

## Đóng góp

Vui lòng đọc [CONTRIBUTING.vi.md](CONTRIBUTING.vi.md) để biết chi tiết về các quy tắc thông báo commit và quy trình phát triển.

---

## Production

```bash
yarn start
```

`yarn start` build ứng dụng rồi khởi động máy chủ. Đặt các biến production bên dưới và chuẩn bị cơ sở dữ liệu trước lần chạy đầu. Bản build đặt giao diện trong `dist/public/`, máy chủ trong `dist/boot.js` và script chuẩn bị cơ sở dữ liệu trong `dist/db/prepare.js`.

### Yêu cầu production

| Yêu cầu                | Thiết lập                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **CORS**               | Đặt `CORS_ORIGINS` thành origin cụ thể (wildcard `*` bị từ chối trong production)                                          |
| **Secret**             | Đặt `APP_SECRET` thành giá trị ngẫu nhiên mạnh                                                                             |
| **Mật khẩu admin**     | Đặt `ADMIN_PASSWORD` (được băm Argon2 khi seed lần đầu)                                                                    |
| **Redis** (tùy chọn)   | Đặt `REDIS_ENABLED=true` và cấu hình `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`                                            |
| **Database URL**       | Đặt `DATABASE_URL` thành đường dẫn có thể ghi (dùng Docker volume để lưu trữ)                                              |
| **Proxy đáng tin cậy** | Nếu đứng sau reverse proxy, thêm CIDR của nó vào `TRUSTED_PROXY_CIDRS` để `X-Forwarded-For` được tin cậy cho rate limiting |

### Docker (từ GitHub Packages)

Tạo `.env.docker.local` chứa `APP_SECRET` và `ADMIN_PASSWORD` của bạn, mỗi dòng theo dạng `KEY=value`. Lệnh chạy độc lập dưới đây đặt origin cho dashboard tại cổng 3000.

```bash
docker pull ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
docker run -d --name json-api-dashboard \
  -p 127.0.0.1:3000:3000 \
  --env-file .env.docker.local \
  -e DATABASE_URL=file:./data/local.db \
  -e CORS_ORIGINS=http://localhost:3000 \
  -v json-api-dashboard-data:/app/data \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
curl -fsS --retry 20 --retry-connrefused http://localhost:3000/api/health
```

Đặt `APP_SECRET`, `ADMIN_PASSWORD` và `CORS_ORIGINS` trong môi trường shell hoặc tệp `.env` trước khi chạy Compose. Cấu hình Compose mặc định build từ mã nguồn.

```bash
docker compose up
```

Image dùng Node.js 26 Alpine với build nhiều giai đoạn. Mỗi lần khởi động, entrypoint chạy `yarn db:prepare` để áp dụng migration còn thiếu, khởi tạo cấu hình và tài khoản quản trị chưa có. Đặt `SEED_DATA_ON_STARTUP=true` nếu muốn tải dữ liệu mẫu bên ngoài khi tất cả bảng tài nguyên đều trống. Nếu dùng `SKIP_SEED=true`, hãy cung cấp cơ sở dữ liệu đã có schema và tự chuẩn bị các cài đặt cần dùng. Volume giữ lại dữ liệu và lịch sử migration qua các lần chạy. Sao lưu cơ sở dữ liệu hiện có trước khi nâng cấp; khóa ngoại không hợp lệ hoặc username trùng lặp khiến migration thất bại mà không xóa dữ liệu.

Xem [hướng dẫn image Docker](docs/DOCKER_IMAGES.vi.md) để chọn tag và cấu hình triển khai.

### Kiểm thử container

```bash
bash scripts/container-smoke-test.sh <image-tag>
```

Build image, kiểm tra artifacts runtime (`dist/boot.js`, `dist/db/prepare.js`), chạy container, đợi `/api/health` phản hồi trong 60 giây, và dọn dẹp khi thoát.

### Chính sách commit

Hook và CI dùng cùng bộ kiểm tra tiêu đề Conventional Commits, phần thân dạng bullet và footer. Xem [quy tắc đóng góp](CONTRIBUTING.vi.md) để biết cú pháp và trường hợp ngoại lệ.

## Kiểm thử thủ công

Script curl có sẵn trong `manual/` để kiểm tra cả REST và tRPC endpoints:

Chỉ chạy với instance local riêng, database demo đã seed (có user, post và album ID 1), có Bash, curl, jq. Script dùng ID từ phản hồi tạo mới; không chạy các script admin tự động.

```bash
DEMO_DATABASE=1 bash manual/run-all.sh
```

Kết quả được ghi vào `manual/output/`.

Xem [manual/README.vi.md](manual/README.vi.md) để biết chi tiết các script và cách sử dụng.

Xem [hướng dẫn đóng góp](CONTRIBUTING.vi.md) để kiểm tra coverage theo từng commit.

### Kiểm thử HTTP rate limit

Chỉ chạy trên instance thử nghiệm local riêng, database mới, một worker và không có request đồng thời. Khởi động với `RATE_LIMIT_ENABLED=true`, `RATE_LIMIT_MAX_REQUESTS=6`, `RATE_LIMIT_WINDOW_MS=60000`. Cần Bash, curl và jq.

```bash
BASE_URL=http://127.0.0.1:3000 MAX_REQUESTS=6 bash manual/rate-limit.sh
```

Script kiểm tra HTTP 200/429, bộ đếm, headers, Retry-After và health endpoint. Dùng `EXPECTED_STORE=redis` khi Redis được cấu hình; mặc định là memory. Trên mỗi instance mới, `MODE=method METHOD=POST` (hoặc HEAD/GET/PUT/PATCH/DELETE) kiểm tra giới hạn theo method. `MODE=disabled` cần instance khởi động với limiter tắt. `MODE=runtime` cần instance mới với limiter tắt, khóa/mật khẩu admin qua biến `ADMIN_PASSWORD`; chế độ này cập nhật cấu hình trên instance thử nghiệm. `WAIT_FOR_RECOVERY=true` kiểm tra phục hồi sau thời gian block thực tế; mặc định bỏ qua bước chờ. Lỗi trả exit code khác 0. Không chạy trên server dùng chung hoặc dữ liệu thật.

## Tham khảo

- [Node.js JSON API Server](https://github.com/dangkhoa2016/Nodejs-JSON-API-Server) — API REST viết bằng JavaScript, dùng thư viện chuẩn của Node.js, SQLite và Redis client tự triển khai.
- [Python JSON API Server](https://github.com/dangkhoa2016/Python-JSON-API-Server) — API REST viết bằng Python, dùng FastAPI, SQLAlchemy bất đồng bộ và tài liệu OpenAPI tương tác.

## Favicon

Các file favicon (`favicon.ico`, `favicon.png`, `favicon.svg`) được dựa trên [robot sticker](public/license.md) bởi Stickers - Flaticon.

## Nhật ký HTTP request

Mặc định, mỗi HTTP request được ghi ra stdout dưới dạng một bản ghi JSON chứa phương thức HTTP, pathname, mã trạng thái và thời gian xử lý tính bằng mili giây. Query string, header và nội dung request/response không được ghi. Đặt `HTTP_LOG_ENABLED=false` trong biến môi trường để tắt access log của ứng dụng.

## Giấy phép

[MIT](LICENSE) — Copyright (c) 2026 Đăng Khoa &lt;i.am@dangkhoa.dev&gt;

### Cấu hình runtime độc lập hosting

Đặt `SEED_API_BASE_URL` để chọn nguồn seed tương thích (mặc định `https://jsonplaceholder.typicode.com`; không có dấu gạch chéo cuối). Sáu resource phải trả về mảng JSON có trường và khóa ngoại tương thích. Đổi URL không thay thế database hiện có.

Đặt `HEADER_ADMIN_AUTHENTICATION` để chọn tên header quản trị khi khởi động (mặc định `X-Dashboard-Session`). `Authorization` dùng `Bearer <token>`; header tùy chỉnh như `X-Auth-Token` hoặc `Master-Admin-Token` dùng credential ứng dụng dạng raw. Header tùy chỉnh không fallback sang header khác. Khởi động lại tiến trình sau khi đổi biến môi trường; không cần rebuild image hay migration. Hosting gateway phải chuyển tiếp header đã chọn. Trong chế độ Dashboard mặc định, Bearer cũ chỉ được dùng khi không có session header. Vue đọc tên header từ GET /api/config; tải lại trang sau khi khởi động lại.

### Redis và proxy khi triển khai

Docker khởi động Redis cục bộ theo mặc định khi không có cấu hình kết nối Redis bên ngoài. Redis chỉ lắng nghe trên loopback; không lưu counter xuống đĩa. Counter có thể bắt đầu lại khi container được thay thế. Đặt `LOCAL_REDIS_ENABLED=false` để quản lý Redis bên ngoài; giữ cấu hình kết nối hiện hữu. Không coi memory fallback là Redis đang hoạt động: kiểm tra `X-RateLimit-Store` trên request có rate limit.

Cấu hình `TRUSTED_PROXY_CIDRS` theo các IP/CIDR proxy thực tế được tin cậy. Không cần Cloudflare hoặc một reverse proxy cụ thể; request trực tiếp sử dụng IP của kết nối. Chỉ tin forwarded headers từ chuỗi proxy đã xác thực và chuẩn hóa headers. Không dùng trust-all CIDR.

`GET /api/health` bổ sung `redis` (`connected`, `disconnected`, `disabled`) và `rateLimit` (`enabled`, `max`, `windowMs`). HTTP 200/503 tiếp tục phản ánh trạng thái database; Redis mất kết nối có thể sử dụng memory fallback.
