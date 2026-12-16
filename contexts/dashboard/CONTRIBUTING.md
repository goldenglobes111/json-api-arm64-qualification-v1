# Contributing to JSON API Server

Thank you for your interest in contributing! This document provides guidelines and information for contributors.

## Commit Message Convention

This project uses [Conventional Commits](https://www.conventionalcommits.org/) with [commitlint](https://commitlint.js.org/) enforcement.

### Format

```
<type>[(<scope>)][!]: <description>

- Explain what changed and why.

[optional footers]
```

### Types

| Type | Description | Example |
|------|-------------|---------|
| `feat` | New feature | `feat(api): add user authentication` |
| `fix` | Bug fix | `fix(frontend): resolve dark mode toggle` |
| `docs` | Documentation only | `docs: add API endpoints documentation` |
| `style` | Code style (formatting, semicolons) | `style: format code with prettier` |
| `refactor` | Code refactoring | `refactor(api): extract auth middleware` |
| `perf` | Performance improvements | `perf(db): optimize query performance` |
| `test` | Adding/updating tests | `test(api): add rate limiter tests` |
| `chore` | Build/tooling changes | `chore: update dependencies` |
| `ci` | CI configuration | `ci: add GitHub Actions workflow` |
| `revert` | Revert previous commit | `revert: undo auth changes` |

### Rules

1. Use an imperative subject of at most 72 characters. Add a scope such as `(api)` or `(web)` when it helps.
2. Leave a blank line after the subject. Include at least one bullet starting with `- `. Keep each line within 100 characters, and indent wrapped bullet lines by two spaces.
3. Describe the behavior or reason for the change in the bullets. When needed, add footers such as `Refs #123` or `BREAKING CHANGE:` after a blank line.
4. Git generates merge messages. CI skips merge commits and Dependabot commits. Authored `revert:` commits follow the same rules as other authored commits.

### Examples

#### Good

```
feat(api): add user authentication endpoint

- Implement JWT token generation
- Add password hashing with bcrypt
- Include refresh token rotation

Closes #123
```

```
fix(frontend): resolve dark mode toggle not persisting

- Store theme preference in localStorage
- Apply theme on page load

Fixes #456
```

```
test(api): add rate limiter edge case tests

- Test in-memory fallback when Redis is unavailable
- Cover circuit breaker state transitions
- Test CIDR matching and IP normalization edge cases
```

#### Bad

```
Added new feature (missing type, not imperative)
```

```
fix stuff (too vague)
```

```
FEAT(API): ADD USER AUTHENTICATION (uppercase not allowed)
```

### Commit Size

Each commit's staged changes are checked by a local pre-commit hook. CI checks each individual PR commit independently.

| Total +/- lines | Action |
|-----------------|--------|
| >600 | Warning displayed |
| >1000 | Hook blocks commit with error |

The checker uses `git diff --cached --numstat` locally and `git diff <commit>^ <commit> --numstat` in CI, summing both additions and deletions. Lockfiles, minified assets, snapshots, migrations, and binary files are exempt.

**When a commit exceeds 500 lines, consider splitting:**

1. Implementation changes first
2. Test updates in a separate commit
3. Documentation in another commit

### Commit Order Guidelines

Follow layered architecture order:

```
Infrastructure → Database → API Core → API Features → API Integration
→ Frontend Shell → Frontend Components → Frontend Pages
→ Tooling → Documentation
```

**Rule:** Commit dependencies before dependents. Example: DB schema before API handlers.

### Feature → Test Pattern

Acceptable pattern for splitting large changes:

1. `feat(scope): add feature implementation` — code only
2. `test(scope): add feature tests` — tests for that feature

**Notes:**
- Feature commit may have low coverage temporarily
- Test commit brings coverage back to 100%
- Both commits together should meet coverage threshold

### Auto-generated Files

- Commit `yarn.lock` / `package-lock.json` together with `package.json`
- Do not commit auto-generated files separately
- Do not review auto-generated files in PRs

### Running Tests Before Commit

```bash
# Run all tests
yarn test

# Run specific test suite
yarn test api/__tests__
yarn test web/__tests__

# Check coverage
yarn test:coverage
```

### Pre-commit Hooks

Husky runs automatically before each commit:
- ESLint for code quality
- Prettier for formatting
- Type checking with vue-tsc/tsc

## Development Workflow

### 1. Fork and Clone

```bash
git clone https://github.com/your-username/json-api-server-with-dashboard-ui.git
cd json-api-server-with-dashboard-ui
```

### 2. Install Dependencies

```bash
yarn install
```

### 3. Create Feature Branch

```bash
git checkout -b feat/your-feature-name
```

### 4. Make Changes and Test

```bash
# Make your changes
yarn test  # Ensure tests pass
yarn lint  # Ensure code style
```

### 5. Commit and Push

```bash
git add .
git commit -m "docs(readme): fix the Docker quick start" \
  -m "- Add the required CORS origin to the standalone command."
git push origin feat/your-feature-name
```

### 6. Create Pull Request

- Provide clear description of changes
- Reference any related issues
- Ensure all CI checks pass

## Code Style

- **TypeScript** for all backend code
- **Vue 3 Composition API** for frontend
- **Tailwind CSS** for styling
- **ESLint + Prettier** for formatting

## Testing

- **Backend**: Vitest with 100% coverage target
- **Frontend**: Vue Test Utils with jsdom
- **Integration**: Real SQLite + HTTP tests

### Commit coverage verification

A per-commit coverage tool with a safety fixture harness is in `manual-test-coverage/`:

- **Default** (no arguments): includes every commit from root through `HEAD`.
- **Explicit `BASE HEAD`**: base-exclusive `BASE..HEAD` range (standard Git semantics).
- Run the harness in CI via `yarn test:coverage-verifier`.

```bash
# Verify coverage for all commits from root to HEAD (default, root included)
bash manual-test-coverage/verify-commit-coverage.sh

# Verify BASE..HEAD (BASE excluded)
bash manual-test-coverage/verify-commit-coverage.sh <base-sha> <head-sha>

# Customize threshold, project root, test command, or output directory
bash manual-test-coverage/verify-commit-coverage.sh \
  --threshold 90 \
  --project-root /path/to/repo \
  --test-command "yarn test:coverage" \
  --install \
  --output-dir /tmp/commit-coverage

# Run the fixture harness (isolated, not real project coverage)
yarn test:coverage-verifier
```

**Flags**: `--threshold <n>` (default 80), `--project-root <path>`, `--test-command <cmd>`, `--output-dir <path>` (default `manual-test-coverage/`), `--install` (enable dependency installation). The verifier uses git worktrees to check each commit in isolation without leaving dirty state.

## Changelog drafts

Run `bash scripts/generate-changelog.sh` to write `changelog-draft.md` for review. To select an output file and revision range, run `bash scripts/generate-changelog.sh /tmp/changelog.md BASE`. Review the draft before updating `CHANGELOG.md`.

## Questions?

If you have questions, please open an issue or reach out to the maintainers.
