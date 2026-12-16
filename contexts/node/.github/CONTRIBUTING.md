# Contributing

> Language / Ngôn ngữ: **English** | [Tiếng Việt](CONTRIBUTING.vi.md)

Thank you for considering contributing to this project.

## Development Setup

```bash
git clone https://github.com/dangkhoa2016/Nodejs-JSON-API-Server.git
cd Nodejs-JSON-API-Server
yarn install --frozen-lockfile
```

## Setting up the database

```bash
yarn db:setup   # migrate + seed (required before first start)
```

## Running Tests

```bash
yarn test              # run all tests once
yarn test:watch        # watch mode
yarn test:coverage     # run with V8 coverage report
```

## Code Style

- Prefer Node.js built-ins over third-party dependencies where possible
- Keep functions focused and small
- Follow the existing patterns in `src/` and `tests/`

## Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with an imperative subject of at most 72 characters. Scope is optional. Leave one blank line after the subject and add at least one `- ` bullet describing what changed or why. Keep body and footer lines within 100 characters. Put any footers after another blank line.

```bash
git commit -m "docs(readme): document the clean-install workflow" \
  -m "- Install dependencies from yarn.lock before setting up SQLite."
```

## Pull Request Process

1. Fork the repo and create a branch from `main`
2. Add tests for any new functionality
3. Ensure all tests pass (`yarn test`)
4. Update documentation if needed
5. Submit a pull request with a clear description

## Reporting Bugs

Open an issue with:
- Steps to reproduce
- Expected vs actual behavior
- Node.js version and OS
