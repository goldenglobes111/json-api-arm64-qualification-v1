# Hướng dẫn đóng góp

> Language / Ngôn ngữ: [English](CONTRIBUTING.md) | **Tiếng Việt**

## Thiết lập môi trường

```bash
git clone https://github.com/dangkhoa2016/Python-JSON-API-Server.git
cd Python-JSON-API-Server
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
```

Đọc [README](../README.md) để cấu hình cơ sở dữ liệu và môi trường phù hợp.

## Kiểm thử

```bash
pytest
```

Tham khảo [hướng dẫn kiểm thử](../docs/TESTING.md). Không sử dụng cơ sở dữ liệu production cho kiểm thử.

## Phong cách mã nguồn

Tuân thủ PEP 8, type hints, docstring cho interface công khai và cấu trúc app/ và tests/.

## Commit message

Dùng [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) với subject ở dạng mệnh lệnh, tối đa 72 ký tự. Sau một dòng trống, thêm ít nhất một bullet `- ` mô tả thay đổi hoặc lý do; body và footer tối đa 100 ký tự mỗi dòng. Footer cách body một dòng trống.

## Pull request

1. Fork repository và tạo branch từ `main`.
2. Bổ sung kiểm thử cho hành vi thay đổi.
3. Chạy kiểm thử và cập nhật tài liệu nếu cần.
4. Mô tả thay đổi, cách kiểm thử và ảnh hưởng tương thích trong PR.

Báo lỗi bằng issue template, kèm phiên bản Python, hệ điều hành và bước tái hiện. Không gửi token, mật khẩu hoặc dữ liệu riêng tư. Báo lỗ hổng theo [SECURITY.vi.md](SECURITY.vi.md).
