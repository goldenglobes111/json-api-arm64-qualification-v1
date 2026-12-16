# Tài liệu Kỹ thuật

> 🌐 Language / Ngôn ngữ: [English](TECHNICAL.md) | **Tiếng Việt**

> Kiến trúc, ghi chú triển khai, và thiết kế nội bộ của JSON Server with Dashboard UI.

## Kiến trúc

```
JSON-API-Server-With-Dashboard-UI/
├── api/
│   ├── boot.ts                 # Entry point Hono server — middleware, routes, phục vụ static production
│   ├── context.ts              # Factory context tRPC (rate limiter, admin sessions, cache)
│   ├── router.ts               # Router tRPC chính (hợp nhất jsonServerRouter + adminRouter)
│   ├── middleware.ts            # Middleware tRPC (publicQuery — không auth, adminQuery — cần token)
│   ├── jsonServerRouter.ts     # Thủ tục CRUD tổng quát cho 6 tài nguyên (list, getById, create, update, delete, count)
│   ├── adminRouter.ts          # Thủ tục admin (auth: login/verify, settings: list/update, data: seed/resetDatabase)
│   ├── lib/
│   │   ├── env.ts              # Cấu hình môi trường tập trung với xác thực Zod
│   │   ├── adminAuth.ts        # Token session trong bộ nhớ với TTL 24h
│   │   ├── ratelimit.ts        # Redis Lua + in-memory LRU + circuit breaker
│   │   ├── redis.ts            # Redis client (ioredis) với cache helpers
│   │   └── vite.ts             # Phục vụ static file production qua `hono/serve-static`
│   └── __tests__/              # Bộ test backend (19 file)
├── db/
│   ├── schema.js               # Schema Drizzle — 7 bảng (users, posts, comments, albums, photos, todos, settings)
│   ├── relations.ts            # Quan hệ Drizzle — users → posts → comments, users → albums → photos, v.v.
│   ├── seed.js                 # Lấy dữ liệu từ JSONPlaceholder và insert qua Drizzle
│   ├── seed-settings.js        # Nạp bảng settings từ biến .env
│   ├── seed-admin.js           # Băm mật khẩu admin với Argon2 và lưu vào settings
│   └── migrations/             # File migration SQL đã sinh
├── web/                        # Frontend Vue 3
│   ├── main.ts                 # Entry app — tạo Vue app, cài router, plugin tRPC, Vue Query
│   ├── App.vue                 # Component gốc (bao bọc RouterView + Toaster)
│   ├── providers/trpc.ts       # tRPC client dạng Vue plugin với httpBatchLink
│   ├── composables/
│   │   ├── useAuth.ts          # Trạng thái auth admin (login/logout/session qua Vue Query)
│   │   ├── useTheme.ts         # Chế độ tối — auto/light/dark với lắng nghe hệ thống
│   │   └── useResourceCrud.ts  # CRUD tổng quát — list/create/update/delete qua tRPC
│   ├── components/
│   │   ├── AppLayout.vue       # Sidebar responsive + nội dung chính + header
│   │   ├── ResourcePage.vue    # Trang CRUD tái sử dụng — dialog create/edit/delete, tìm kiếm, sắp xếp, phân trang
│   │   ├── ResourceTable.vue   # Bảng dữ liệu với tiêu đề sắp xếp và phân trang
│   │   ├── ResourceSearch.vue  # Thanh tìm kiếm với chuyển đổi chế độ client/server
│   │   └── ui/                 # 10 component cơ bản (Button, Dialog, Input, Label, Table, v.v.)
│   ├── pages/                  # 8 component trang (Home, Users, Posts, Comments, Albums, Photos, Todos, Settings)
│   └── __tests__/              # Bộ test frontend (29 file)
└── manual/                     # Script curl test theo tài nguyên (REST + tRPC)
```

### Luồng khởi động

```
bin/ → vite.config.ts (dev) hoặc node dist/boot.js (production)
         │
         ├── api/lib/env.ts          — Tải .env, xác thực với schema Zod
         │                            (từ chối wildcard CORS trong production)
         ├── api/lib/redis.ts        — Kết nối Redis (nếu được bật)
         ├── api/lib/ratelimit/index.ts   — Khởi tạo rate limiter (Redis hoặc in-memory)
         ├── api/lib/adminAuth.ts    — Khởi tạo session store
         ├── db/schema.ts            — Định nghĩa schema Drizzle
         └── api/router.ts           — Xây dựng tRPC router
                  │
         Hono Server (api/boot.ts)
           ├── CORS middleware (cần origin cụ thể trong production)
           ├── Body size limiter (50 MB — stream với phát hiện body không đọc được)
           ├── Rate limiter middleware (/api/* — đếm và chặn bằng Lua nguyên tử / in-memory LRU)
           ├── tRPC handler (/api/trpc/*)
           ├── REST compatibility routes (/api/:resource)
           ├── Admin REST routes (/api/admin/...)
           └── Static files (production only)
```

**Entrypoint Docker** (`docker-entrypoint.sh`): Mỗi lần khởi động trừ khi `SKIP_SEED=true`, chạy `yarn db:prepare` thực thi `dist/db/prepare.js` đã biên dịch — áp dụng migration còn thiếu từ `db/migrations/` trong transaction, khởi tạo cấu hình và tài khoản quản trị. Dữ liệu mẫu chỉ được nạp khi đặt `SEED_DATA_ON_STARTUP=true` và tất cả bảng tài nguyên đều trống. Seed được biên dịch sẵn trong `yarn build` qua `scripts/build-seeds.sh` (esbuild bundle `db/seed.js`, `db/seed-settings.js`, `db/seed-admin.js` vào `dist/db/`).

Mã nạp dữ liệu mẫu nằm trong `db/seed-data.js`. Bundle máy chủ dùng các hàm này qua thủ tục quản trị. Chạy CLI riêng qua `yarn db:seed` để nạp dữ liệu chủ động. Khi đặt `SKIP_SEED=true` trong Docker, hãy cung cấp cơ sở dữ liệu đã có schema.

### Luồng xử lý yêu cầu

**Yêu cầu REST:**
```
GET /api/posts?_page=1&_limit=10&q=hello
         │
    Hono route handler
         │
    boot.ts: getJsonCaller(c)
         │
    ├── appRouter.createCaller({ req, resHeaders })
    │   └── caller.json.posts.list({ page, limit, q })
    │       └── jsonServerRouter.ts handleList()
    │           ├── Xây dựng truy vấn Drizzle (select, where, orderBy, limit, offset)
    │           └── Trả về { data, total }
    │
    └── c.json(result) → JSON response
```

**Yêu cầu tRPC:**
```
POST /api/trpc
  Content-Type: application/json
  Body: {"batch":[{"procedure":"json.posts.list","input":{...}}]}
         │
    fetchRequestHandler({ router: appRouter, createContext })
         │
    ├── createContext({ req }) → inject rateLimiter, cache, adminAuth
    ├── middleware.ts publicQuery → xác thực truy cập công khai
    ├── jsonServerRouter.ts → handleList → truy vấn Drizzle
    └── Phản hồi được tuần tự hóa SuperJSON
```

---

## Ghi chú triển khai

### Thiết kế hai mặt API (REST + tRPC)

Các route REST trong `boot.ts` là adapter HTTP mỏng ủy thác cho tRPC router qua `appRouter.createCaller()`. Mỗi handler REST:

1. Xác thực tên tài nguyên với `VALID_RESOURCES`
2. Tạo tRPC caller từ context yêu cầu
3. Gọi thủ tục tRPC tương ứng
4. Trả về kết quả dạng JSON

Điều này đảm bảo business logic chỉ tồn tại một lần trong tRPC router. Lớp REST chỉ đơn thuần là chuyển đổi giao thức — không trùng lặp.

### Handler CRUD tổng quát

`api/jsonServerRouter.ts` xuất các hàm handler tái sử dụng (`handleList`, `handleCreate`, `handleUpdate`, `handleDelete`, `handleGetById`, `handleCount`) và cấu hình chúng cho từng tài nguyên với:

- **Tham chiếu bảng** — bảng Drizzle nào cần truy vấn
- **Trường có thể tìm kiếm** — cột nào được tìm kiếm bởi tham số `q`
- **Trường sắp xếp được phép** — danh sách trắng cho tham số `_sort` (NGĂN CHẶN SQL injection)
- **Tuần tự hóa** — serialize/deserialize tùy chỉnh cho trường JSON (vd: `address`/`company` của user)

Cấu hình tài nguyên là một mảng các đối tượng `ResourceConfig<TPrimary>` tham số hóa các handler tổng quát.

### Context tRPC

`api/context.ts` tạo đối tượng context cho mỗi yêu cầu chứa:

- **`req`** — đối tượng Request thô
- **`resHeaders`** — header có thể thay đổi cho phản hồi
- **`rateLimiter`** — thể hiện rate limiter đơn thể
- **`cache`** — helper cache Redis (hoặc null nếu bị tắt)
- **`adminAuth`** — trình quản lý session admin

Context được inject vào mọi thủ tục tRPC qua callback `createContext`. Middleware trong `middleware.ts` dùng `publicQuery` (không cần auth) và `adminQuery` (cần token session) để kiểm soát truy cập.

### Rate Limiter

`api/lib/ratelimit/index.ts` dùng hai tầng:

1. **Tầng Redis** — Lua script nguyên tử quản lý bộ đếm, thời gian chặn và lịch sử vi phạm bằng ba key có TTL. Request trong lần chặn đang hiệu lực không kéo dài thời gian chặn. Khi Redis lỗi, chuyển sang bộ nhớ mà không gửi lại lệnh có kết quả không xác định.
2. **Tầng in-memory** — Map LRU (tối đa 10.000 mục) với thời gian chặn 5 phút, 20 phút và 1 giờ. Lịch sử vi phạm có thời hạn 4 giờ; `X-RateLimit-Reset` là Unix timestamp tuyệt đối ở cả hai tầng.

**Trọng số request**: Các phương thức HTTP chia giới hạn request đã cấu hình theo trọng số tương ứng — GET/HEAD=1, POST/PUT/PATCH=2, DELETE=3. Điều này ngăn các mutation tốn kém làm bão hòa cửa sổ.

**Circuit breaker**: Theo dõi lỗi Redis; sau 3 lần lỗi liên tiếp, mở trong 30 giây, sau đó nửa mở. Các lần kiểm tra rate-limit đều kiểm tra breaker trước để tránh tấn công Redis đã gặp sự cố.

Redis tự kết nối lại với backoff giới hạn tối đa 5 giây; từng lệnh có giới hạn retry và lệnh chưa nhận phản hồi không tự gửi lại. Bộ đếm dự phòng trong bộ nhớ độc lập với Redis trong thời gian gián đoạn.

**Phân giải IP client**: `resolveClientIpFromHeaders` trong `ipUtils.ts` trích xuất IP client từ `X-Forwarded-For`, nhưng chỉ tin tưởng IP trong biến môi trường `TRUSTED_PROXY_CIDRS` (mặc định: chỉ loopback). Nếu peer trực tiếp không phải là proxy đáng tin cậy, IP của nó được dùng trực tiếp (không dùng header forwarded). Điều này ngăn giả mạo IP qua proxy không đáng tin cậy.

**Giới hạn đăng nhập**: `adminRouter.ts` triển khai giới hạn IP riêng cho đăng nhập — 5 lần thử trong 15 phút, áp dụng với IP client đã phân giải (cùng cơ chế proxy-aware như rate limiter chính).

### Xác thực Admin

`api/lib/adminAuth.ts` quản lý session trong bộ nhớ dùng `Map<string, AdminSession>`:

- Token được sinh qua `crypto.randomUUID()`
- Session hết hạn sau 24 giờ (kiểm tra khi truy cập)
- Đăng nhập xác thực với mật khẩu đã băm Argon2 trong bảng settings, dùng so sánh an toàn thời gian (`timingSafeEqual`) cho username
- Đăng xuất hủy session ngay lập tức
- Số lần đăng nhập bị giới hạn theo IP: 5 lần thử trong 15 phút (áp dụng trong `adminRouter.ts` với cùng cơ chế phân giải IP proxy-aware như rate limiter)
- Các setting nhạy cảm (`ADMIN_PASSWORD_HASH`, `APP_SECRET`, `REDIS_PASSWORD`) được che thành `********` trong phản hồi API trừ khi được tiết lộ rõ ràng qua mutation `reveal`

### Schema Database

7 bảng với Drizzle ORM:

- **users** — `id`, `name`, `username`, `email`, `address` (chuỗi JSON), `phone`, `website`, `company` (chuỗi JSON)
- **posts** — `id`, `user_id`, `title`, `body`
- **comments** — `id`, `post_id`, `name`, `email`, `body`
- **albums** — `id`, `user_id`, `title`
- **photos** — `id`, `album_id`, `title`, `url`, `thumbnail_url`
- **todos** — `id`, `user_id`, `title`, `completed` (boolean)
- **settings** — `id`, `key` (duy nhất), `value`, `type`, `label`, `description`, `group`, `is_public` (boolean)

Quan hệ: `users → posts` (1:N), `posts → comments` (1:N), `users → albums` (1:N), `albums → photos` (1:N), `users → todos` (1:N).

`address` và `company` được lưu dưới dạng chuỗi JSON và được phân tích khi đọc qua `deserializeUser`/`serializeUser` trong tRPC router.

### Kiến trúc Frontend

- **Quản lý state**: TanStack Vue Query xử lý toàn bộ async state (caching, refetching, optimistic updates). Mutation CRUD hủy truy vấn danh sách khi thành công.
- **tRPC client**: Được tạo qua `createTRPCVueQueryClient()` với `httpBatchLink` trong `web/providers/trpc.ts`. Kết hợp với Vue Query để tự động quản lý cache.
- **CRUD tổng quát**: Composable `useResourceCrud` cung cấp các thao tác `list`, `create`, `update`, `delete` và trạng thái loading/error cho bất kỳ tài nguyên nào. Được dùng bởi tất cả 6 trang tài nguyên.
- **Component UI**: Các component cơ bản (Table, Button, Dialog, Input, v.v.) được xây dựng với `class-variance-authority` để quản lý biến thể và `tailwind-merge` để kết hợp class.
- **Theme**: Composable `useTheme` quản lý ref `theme` (auto/light/dark). Ở chế độ auto, lắng nghe thay đổi `prefers-color-scheme` và chuyển đổi class `.dark` trên `<html>`.

### Chiến lược Kiểm thử

**Backend (Vitest, môi trường `node`):**

- Test dùng database SQLite trong bộ nhớ (`:memory:`) để tránh tác dụng phụ
- `api/__tests__/vitest.setup.ts` đặt tất cả biến môi trường và tắt Redis/rate-limiting cho test
- Các file test API bao phủ: REST endpoints, tRPC procedures, rate limiter, Redis cache, admin auth, settings, env config, trường hợp biên
- Integration tests chạy với HTTP server thật qua `app.request()`

**Frontend (Vitest, môi trường `jsdom`):**

- Component được test với `@vue/test-utils` (shallowMount + mount)
- tRPC calls được giả lập để tránh phụ thuộc server
- Vue Router, Lucide icons, và window.matchMedia được giả lập
- Kiểm thử bao phủ các component, composable, trang và hàm tiện ích

### Cấu hình CORS

`api/boot.ts` áp dụng middleware CORS của Hono với origin từ `env.corsOriginList`:

- Trong **development** (`NODE_ENV !== "production"`), wildcard `*` được chấp nhận (tất cả origin).
- Trong **production**, wildcard bị **từ chối khi khởi động** với thông báo lỗi rõ ràng. Đặt `CORS_ORIGINS` thành danh sách origin cụ thể, phân tách bằng dấu phẩy (ví dụ: `https://example.com,https://admin.example.com`). Các mục trùng lặp được loại bỏ.
- Middleware đặt `credentials: true` để hỗ trợ cookie session.

### Kiểm soát Kích thước Body

`api/lib/bodyLimit.ts` áp dụng giới hạn **50 MB** cho request POST/PUT/PATCH:

- Đầu tiên kiểm tra header `Content-Length` — nếu không phải số, trả về 400 `"Request body unreadable"`.
- Sau đó stream body qua reader, hủy nếu vượt quá và trả về 413 `"Request body too large"`.
- Lỗi đọc stream tạo ra 400 `"Request body unreadable"` — ngăn request chunked bị lỗi đến được code ứng dụng.

### Dev Server

Trong môi trường phát triển, `@hono/vite-dev-server` chạy Hono API server bên trong Vite dev server. Cả frontend và backend đều hưởng lợi từ hot module replacement (HMR). Vite tự động proxy các yêu cầu `/api/*` đến Hono server.

## Biến môi trường

| Biến                      | Bắt buộc        | Mặc định                                                | Mô tả                                                                                                                                                              |
| ------------------------- | --------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_SECRET` | Có (production) | Giá trị ngẫu nhiên khi phát triển | Khóa ký phiên đăng nhập. |
| `DATABASE_URL` | Có (production) | `file:./local.db` khi phát triển | Chuỗi kết nối libSQL. |
| `PORT`                    | Không           | `3000`                                                  | Cổng server                                                                                                                                                        |
| `REDIS_ENABLED`           | Không           | `false`                                                 | Bật Redis cho giới hạn tần suất và bộ nhớ đệm tùy chọn                                                                                                                                                  |
| `REDIS_HOST`              | Không           | `localhost`                                             | Redis host                                                                                                                                                         |
| `REDIS_PORT`              | Không           | `6379`                                                  | Redis port                                                                                                                                                         |
| `REDIS_PASSWORD`          | Không           | —                                                       | Redis password                                                                                                                                                     |
| `REDIS_URL` | Không | — | Chuỗi kết nối Redis. Ưu tiên giá trị trong SQLite, sau đó đến biến môi trường và cấu hình host/port. |
| `CACHE_TTL_SECONDS` | Không | `300` | Thời gian lưu kết quả truy vấn trong bộ nhớ đệm, tính bằng giây |
| `CACHE_ENABLED`           | Không           | `false`                                                 | Bật query caching                                                                                                                                                  |
| `RATE_LIMIT_ENABLED` | Không | `true` | Bật giới hạn tần suất |
| `RATE_LIMIT_MAX_REQUESTS` | Không           | `100`                                                   | Số request tối đa mỗi cửa sổ                                                                                                                                       |
| `RATE_LIMIT_WINDOW_MS`    | Không           | `60000`                                                 | Thời gian cửa sổ (ms)                                                                                                                                              |
| `ADMIN_USERNAME`          | Không           | —                                                       | Tên đăng nhập admin                                                                                                                                                |
| `ADMIN_PASSWORD` | Có khi chạy Docker hoặc nạp tài khoản production | Mật khẩu ngẫu nhiên khi phát triển | Mật khẩu đăng nhập quản trị. |
| `DEBUG_SQL`               | Không           | `false`                                                 | Ghi log câu lệnh SQL                                                                                                                                               |
| `CORS_ORIGINS`            | Có (production) | `*`                                                     | Các origin CORS được phép, phân tách bằng dấu phẩy. Wildcard (`*`) bị từ chối trong production — đặt origin cụ thể như `http://localhost:5173,https://example.com` |
| `TRUSTED_PROXY_CIDRS`     | Không           | `127.0.0.1,::1` | Dải CIDR proxy đáng tin cậy để phân giải IP client. Chỉ IP từ proxy đáng tin cậy trong `X-Forwarded-For` mới được dùng cho rate limiting và login throttling       |
| `SKIP_SEED` | Không | `false` | Bỏ qua bước chuẩn bị khi khởi động Docker. Cần chuẩn bị schema trước. |
| `SEED_DATA_ON_STARTUP` | Không | `false` | Nạp dữ liệu mẫu ở lần khởi động container đầu tiên. |
| `DEFAULT_PAGE_SIZE` | Không | `10` | Số bản ghi mặc định mỗi trang. |
| `MAX_PAGE_SIZE` | Không | `100` | Giới hạn bản ghi mỗi request. |

### Header quản trị

`HEADER_ADMIN_AUTHENTICATION=X-Dashboard-Session`. Tên header admin khi khởi động; Authorization dùng Bearer, header tùy chỉnh dùng raw token. Không lưu trong database.

`SEED_API_BASE_URL=https://jsonplaceholder.typicode.com` — nguồn seed trả về sáu mảng JSON tương thích.
