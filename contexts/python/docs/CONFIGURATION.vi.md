# Cấu hình Python JSON API Server

[English](CONFIGURATION.md) | **Tiếng Việt**

## Biến môi trường

Cấu hình đọc từ biến môi trường và tệp `.env` nếu có. Có thể sao chép `.env.example` để bắt đầu. Để đổi cổng chạy qua `run.sh`, đặt `PORT` trong môi trường shell.

### Biến

| Biến                   | Mặc định   | Mô tả                                  |
|------------------------|-------------|----------------------------------------|
| `APP_ENV`               | `development` | Môi trường ứng dụng                    |
| `DEBUG_SQL`             | `false`       | Bật logging query SQL                  |
| `HTTP_LOG_ENABLED` | `true` | Bật nhật ký HTTP JSON ra stdout; chỉ đọc lúc khởi động, không lưu trong bảng settings. |
| `PORT`                 | `3000`      | Port server                            |
| `DB_PATH`              | `./storage/data.db` | Đường dẫn file database SQLite |
| `REDIS_URL`            | _(none)_    | URL kết nối Redis (ưu tiên cao nhất). Định dạng: `redis://user:password@host:port/db` |
| `REDIS_HOST`           | `127.0.0.1` | Host Redis                             |
| `REDIS_PORT`           | `6379`      | Port Redis                             |
| `REDIS_DB`             | `0`         | Chỉ số database Redis                  |
| `REDIS_PASSWORD`       | _(none)_    | Mật khẩu Redis (cho `AUTH`)            |
| `RATE_LIMIT_ENABLED`   | `true`      | Bật/tắt rate limiting                  |
| `RATE_LIMIT_MAX`       | `100`       | Số request tối đa mỗi cửa sổ thời gian |
| `RATE_LIMIT_WINDOW_MS` | `60000`     | Cửa sổ thời gian tính bằng mili giây (mặc định 1 phút) |
| `TRUSTED_PROXIES` | `["127.0.0.1","::1"]` | Mảng JSON chứa IP/CIDR được phép đặt `X-Forwarded-For` hoặc `X-Real-IP`. |
| `SEED_API_BASE_URL`    | `https://jsonplaceholder.typicode.com` | URL cơ sở cho API dữ liệu seed |
| `SEED_DATA_ON_STARTUP` | `false` | Seed dữ liệu demo từ xa khi container khởi động (điều khiển bootstrap container, không phải runtime setting) |
| `SEED_TIMEOUT_SECONDS` | `60` | Tổng thời gian timeout cho seed demo tùy chọn; container thất bại nếu hết hạn |
| `MAX_BODY_SIZE`        | `1048576`   | Kích thước body request tối đa tính bằng byte |
| `DEFAULT_PAGE_SIZE`    | `10`        | Số kết quả mặc định mỗi trang cho phân trang `_page`/`_limit` |
| `MAX_PAGE_SIZE`        | `100`       | Số kết quả tối đa trả về cho mỗi request |
| `ADMIN_KEY`            | `""`        | Master key để xác thực request admin API (Bearer token) |
| **Cập nhật runtime**  | —           | PATCH `RATE_LIMIT_ENABLED`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `DEBUG_SQL`, `DEFAULT_PAGE_SIZE`, `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_DB`, hoặc `REDIS_PASSWORD` qua admin API áp dụng ngay trong worker xử lý yêu cầu; cần nạp lại các worker khác |

## Cài đặt Runtime

14 cài đặt được lưu trong bảng `settings` và tải lúc khởi động:

| Key | Mặc định | Kiểu | Mô tả |
|---|---|---|---|
| `APP_ENV` | `development` | string | Môi trường ứng dụng |
| `PORT` | `3000` | int | Port server HTTP |
| `DB_PATH` | `./storage/data.db` | string | Đường dẫn database SQLite |
| `DEBUG_SQL` | `false` | bool | Bật logging query SQL |
| `REDIS_HOST` | `127.0.0.1` | string | Hostname Redis server |
| `REDIS_PORT` | `6379` | int | Port Redis server |
| `REDIS_DB` | `0` | int | Chỉ số database Redis |
| `REDIS_URL` | _(trống)_ | string | URL Redis đầy đủ (ghi đè host/port/db) |
| `REDIS_PASSWORD` | _(trống)_ | string | Mật khẩu Redis |
| `RATE_LIMIT_ENABLED` | `true` | bool | Bật rate limiting |
| `RATE_LIMIT_MAX` | `100` | int | Số request tối đa mỗi cửa sổ |
| `RATE_LIMIT_WINDOW_MS` | `60000` | int | Thời lượng cửa sổ tính bằng ms |
| `DEFAULT_PAGE_SIZE` | `10` | int | Số kết quả mỗi trang phân trang |
| `ADMIN_KEY` | _(trống)_ | string | Admin auth key (hash argon2) |

Cài đặt được seed từ đối tượng pydantic `Settings` ở lần khởi động đầu tiên với database mới, nên biến môi trường và file `.env` được ưu tiên hơn các giá trị mặc định đã gõ ở trên. Ở các lần khởi động sau, việc seed bị bỏ qua nếu bảng `settings` đã có dữ liệu. API quản trị ghi thay đổi vào cơ sở dữ liệu. Các thay đổi đối với Redis, giới hạn tần suất, ghi log truy vấn và bộ nhớ đệm cấu hình có hiệu lực trong tiến trình xử lý yêu cầu. Khởi động lại các tiến trình còn lại để đọc bản cấu hình đã lưu. Có thể đặt hoặc thay đổi `ADMIN_KEY` ngoài API qua `./scripts/run.sh db:set-admin-key` (với secret là tham số, hoặc nhập tương tác không echo) — trong development lệnh này cũng cập nhật `.env`.

Cờ `HTTP_LOG_ENABLED` khác với `DEBUG_SQL`: cần khởi động lại ứng dụng để thay đổi cờ nhật ký HTTP. Redis dùng chung không đồng bộ cấu hình runtime giữa các worker. Bảo vệ tệp .env vì CLI có thể ghi khóa admin dạng rõ vào đó; bảng settings lưu hash Argon2 của khóa admin.

[Về README](../README.vi.md)

### Header quản trị

`HEADER_ADMIN_AUTHENTICATION=Authorization`. Tên header admin khi khởi động; Authorization dùng Bearer, header tùy chỉnh dùng raw token. Không lưu trong database.
