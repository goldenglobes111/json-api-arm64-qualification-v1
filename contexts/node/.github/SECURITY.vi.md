# Chính sách bảo mật

> Language / Ngôn ngữ: [English](SECURITY.md) | **Tiếng Việt**

## Báo cáo riêng tư

Báo lỗ hổng cho người duy trì qua i.am@dangkhoa.dev. Nêu revision bị ảnh hưởng, cách tái hiện tối thiểu, tác động và bằng chứng đã loại bỏ dữ liệu nhạy cảm. Không công khai chi tiết khai thác, khóa quản trị, thông tin Redis hoặc nội dung cơ sở dữ liệu.

## Lưu ý triển khai

- Dùng ADMIN_KEY mạnh ngoài Git, xoay vòng thông tin bị lộ và hạn chế truy cập quản trị.
- Dùng TLS tại ingress; cấu hình trusted proxy rõ ràng khi có reverse proxy.
- Cập nhật dependency và sao lưu SQLite trước khi thay đổi dịch vụ đã triển khai.
- Dùng dữ liệu giả lập để tái hiện. Demo công khai không phải dịch vụ production được quản lý.

Lỗi thông thường và câu hỏi: xem [hướng dẫn hỗ trợ](SUPPORT.vi.md).
