# Maintainers

> Language / Ngôn ngữ: **English** | [Tiếng Việt](MAINTAINERS.vi.md)

Maintainer: Đăng Khoa ([GitHub](https://github.com/dangkhoa2016), i.am@dangkhoa.dev).

## Review checklist

- Keep commits cohesive and preserve original source attribution.
- Review API compatibility, SQLite constraints, rate limiting and admin authentication when relevant.
- Verify the exact revision with `yarn test:coverage`; review CI and Docker publication checks before releasing.
- Keep English and Vietnamese documentation aligned and verify links.
- Never commit credentials, private logs or database files. See [security](SECURITY.md), [contributing](CONTRIBUTING.md) and [license](../LICENSE).
