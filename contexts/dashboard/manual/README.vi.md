# Kiểm thử thủ công (Manual Testing)

> 🌐 Language / Ngôn ngữ: [English](README.md) | **Tiếng Việt**

Script curl dùng để kiểm tra thủ công API trên cả **REST** lẫn **tRPC**.

## Cấu trúc

| Đường dẫn      | Mô tả                                                            |
|----------------|------------------------------------------------------------------|
| `run-all.sh`   | Chạy các script tài nguyên trong `rest/` rồi đến `trpc/` (không gồm admin)        |
| `rest/*.sh`    | Mỗi script cho một resource/vùng, gọi REST API (`/api/...`)      |
| `trpc/*.sh`    | Coverage tương tự, gọi tRPC API (`/api/trpc/...`)                 |
| `output/`      | File log do `run-all.sh` tạo ra (tự tạo, bị git-ignore)          |

## Điều kiện tiên quyết

Khởi động API server trước để nó lắng nghe tại `http://localhost:3000`.

Chỉ dùng instance local riêng với database demo đã seed, có user, post và album ID 1. Cần Bash, curl và jq. Đặt `DEMO_DATABASE=1` để xác nhận; các script ghi dùng ID trả về từ POST/create. Không chạy trên server dùng chung.

## Chạy toàn bộ

```bash
DEMO_DATABASE=1 bash manual/run-all.sh
```

Output được in ra màn hình và ghi vào `manual/output/run-<timestamp>.log`.

## Chạy từng script

```bash
DEMO_DATABASE=1 bash manual/rest/posts.sh    # chỉ REST
DEMO_DATABASE=1 bash manual/trpc/posts.sh    # chỉ tRPC
```

## Trỏ tới server khác

Các script mặc định dùng `http://localhost:3000`. Có thể ghi đè bằng biến môi trường `BASE_URL`:

```bash
BASE_URL=http://localhost:8080 DEMO_DATABASE=1 bash manual/run-all.sh
```

## Script admin / cần xác thực

Script admin không nằm trong `run-all.sh`. Chỉ dùng tài khoản demo và database dùng một lần. Đặt `DEMO_DATABASE=1` khi chạy riêng; reset toàn bộ chỉ chạy khi đặt thêm `RESET_DEMO_DATABASE=1`. Không lưu token thật vào mã nguồn hoặc log.

`rest/admin.sh` và `trpc/admin.sh` cover các endpoint admin cần token:

Cung cấp `ADMIN_PASSWORD` của tài khoản demo qua biến môi trường (và `ADMIN_USERNAME` nếu khác `admin`). Script đăng nhập và sử dụng session mà không in token. Nạp lại dữ liệu mẫu cần `SEED_DEMO_DATABASE=1`, reset cần `RESET_DEMO_DATABASE=1`.

## Đặc thù tRPC

- Query procedure dùng `GET`; mutation dùng `POST`.
- Input được serialize bằng [superjson](https://superjson.org): `?input={"json":{...}}` cho GET, body `{"json":{...}}` cho POST.

## Danh sách script

| Script       | Nội dung                                                       |
|--------------|----------------------------------------------------------------|
| `admin.sh`   | Login, settings (list/get/update/reset), seed và reset dữ liệu |
| `albums.sh`  | CRUD + lọc theo `userId`                                       |
| `comments.sh`| CRUD + lọc theo `postId` + tìm kiếm full-text                  |
| `photos.sh`  | CRUD + lọc theo `albumId`                                      |
| `posts.sh`   | CRUD + phân trang + lọc + tìm kiếm full-text + sắp xếp         |
| `todos.sh`   | CRUD + lọc theo `userId` / `completed`                         |
| `users.sh`   | CRUD + lọc + tìm kiếm wildcard + full-text + sắp xếp           |
