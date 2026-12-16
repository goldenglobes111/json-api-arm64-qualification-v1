# Changelog

## [1.0.0]

### Added

- REST and tRPC CRUD APIs for users, posts, comments, albums, photos, and todos.
- Vue 3 dashboard with responsive light/dark themes, filtering, sorting, pagination, and relationship selectors.
- SQLite persistence, sample data, resource health and counts, and administrator settings management.
- Redis-backed rate limiting and caching with in-memory fallback and progressive penalties.
- HMAC admin sessions with independent `X-Dashboard-Session` authentication and legacy Bearer compatibility.
- Runtime-configurable admin authentication header; Vue discovers the public header name without a rebuild.

### Changed

- Resource integrity migrations preserve existing data and enforce foreign-key and uniqueness constraints.
- REST PUT replaces fields; PATCH updates only supplied fields, with explicit validation and conflict responses.
- Multi-platform Docker publication requires successful CI for the exact main revision and manual dispatch.

### Security

- Argon2 admin password hashing, login throttling, signed expiring sessions, and sensitive-setting masking.
- Reject invalid custom session headers without falling back to a second credential.

### Testing and documentation

- Automated API, database, and frontend coverage, Playwright browser workflows, and HTTP acceptance scripts.
- English and Vietnamese setup, technical, contribution, and Docker deployment guides.
