# Security policy

> Language / Ngôn ngữ: **English** | [Tiếng Việt](SECURITY.vi.md)

## Private reporting

Report suspected vulnerabilities privately to the maintainer at i.am@dangkhoa.dev. Include the affected revision, minimal reproduction, impact and sanitized evidence. Do not publish exploit details, admin keys, Redis credentials, or database contents in public issues.

## Deployment precautions

- Use a strong ADMIN_KEY stored outside Git, rotate exposed credentials, and restrict administrative access.
- Use TLS at the ingress; set trusted proxies explicitly when behind a reverse proxy.
- Keep dependencies current and back up SQLite before changing a deployed service.
- Use synthetic data for reproduction. A public demo is not a managed production service.

See [support guidance](SUPPORT.md) for ordinary bugs and questions.
