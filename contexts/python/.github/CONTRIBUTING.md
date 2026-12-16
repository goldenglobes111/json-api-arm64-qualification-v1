# Contributing

> Language / Ngôn ngữ: **English** | [Tiếng Việt](CONTRIBUTING.vi.md)

Thank you for considering contributing to this project.

## Development Setup

```bash
git clone https://github.com/dangkhoa2016/Python-JSON-API-Server.git
cd Python-JSON-API-Server
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
```

## Running Tests

```bash
pytest
pytest -v              # verbose
pytest --no-cov -k "test_name"  # specific test
```

## Code Style

- Follow PEP 8
- Use type hints on all function signatures
- Keep functions focused and small
- Write docstrings for public interfaces

## Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with an imperative subject of at most 72 characters. Scope is optional. Leave one blank line after the subject and add at least one `- ` bullet describing what changed or why. Keep body and footer lines within 100 characters. Put any footers after another blank line.

```bash
git commit -m "docs(config): show the trusted proxy format" \
  -m "- Use a JSON array in the example environment file."
```

## Pull Request Process

1. Fork the repo and create a branch from `main`
2. Add tests for any new functionality
3. Ensure all tests pass (`pytest`)
4. Update documentation if needed
5. Submit a pull request with a clear description

## Reporting Bugs

Open an issue with:
- Steps to reproduce
- Expected vs actual behavior
- Python version and OS
