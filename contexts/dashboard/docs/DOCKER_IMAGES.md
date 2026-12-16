# Docker Images

> 🌐 Language / Ngôn ngữ: **English** | [Tiếng Việt](DOCKER_IMAGES.vi.md)

This guide explains how to build and publish **multi-architecture Linux container images** for the application to the **GitHub Container Registry (GHCR)**.

The published image targets:

- `linux/amd64` — Intel/AMD x86-64 Linux hosts, Intel Macs through Docker Desktop, and most Windows PCs through Docker Desktop/WSL2 using Linux containers.
- `linux/arm64` — ARM64 Linux servers, Apple Silicon Macs through Docker Desktop, and ARM64 Windows systems using Linux containers.

For modern Docker users, these two platforms cover the large majority of desktop, server, cloud, macOS, and Windows Docker installations. These are **Linux container images**, not native Windows-container images.

Once the GHCR package is made **public**, anyone can pull it anonymously without a GitHub login or package token.

## Overview

A single publishable image exists:

| Image                                                           | Runtime             | Port | Health check  |
| --------------------------------------------------------------- | ------------------- | ---- | ------------- |
| `ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest` | Node.js 26 (Alpine) | 3000 | `/api/health` |

The image:

- Runs the compiled server (`node dist/boot.js`) under `tini` with a non-root user.
- Exposes port **3000**.
- Runs database, settings and admin preparation on every boot; pending migrations are tracked in the database. Sample data is opt-in with `SEED_DATA_ON_STARTUP=true` (`yarn db:prepare`) and loaded only when all resource tables are empty. `SKIP_SEED=true` skips preparation.
- Ships **no secrets**: all configuration is provided at run time through environment variables (the Docker build ignores `.env` and the runtime `.env` is optional).
- Persists the SQLite database and seeds under `/app/data`; mount a volume there to keep data across container recreation.

## Compatibility target

The recommended published manifest contains:

```text
linux/amd64
linux/arm64
```

This gives users one image tag to pull. Docker automatically selects the correct platform from the multi-platform manifest for the host.

Examples:

| User machine                         | Selected image |
| ------------------------------------ | -------------- |
| Linux on Intel/AMD                   | `linux/amd64`  |
| Linux ARM64 / AWS Graviton           | `linux/arm64`  |
| macOS Intel + Docker Desktop         | `linux/amd64`  |
| macOS Apple Silicon + Docker Desktop | `linux/arm64`  |
| Windows x86-64 + Docker Desktop/WSL2 | `linux/amd64`  |
| Windows ARM64 + Docker Desktop       | `linux/arm64`  |

32-bit ARM, 32-bit x86, PowerPC, s390x, RISC-V, and native Windows containers are outside the supported target unless they are explicitly built and tested later.

## Tag strategy

The following aliases are updated after successful image publication:

| Tag | Meaning |
| --- | --- |
| `latest` | Most recently successfully published multi-platform image |
| `v1` | Alias for the v1 release line |
| `latest-<SHA7>` | Image for a specific abbreviated source revision |
| `latest-amd64` | Linux AMD64 image |
| `latest-arm64` | Linux ARM64 image |

Publication is manually dispatched after CI passes for the exact main SHA, so `latest` can lag behind main. For stable deployments, pin the image by **digest**:

```bash
docker buildx imagetools inspect \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
```

Copy the `Digest: sha256:...` value from the output and run:

```bash
docker run ... ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui@sha256:...
```

## Requirements for manual publishing

- Docker with Buildx enabled (`docker buildx version`).
- For command-line publishing to GHCR: a **GitHub Personal Access Token (classic)** with the `write:packages` scope, owned by `dangkhoa2016` or the target account.
- Docker Desktop normally provides the required emulation support automatically. On a Linux Docker Engine host, QEMU/binfmt may need to be installed when building an architecture different from the host architecture.

> GitHub Packages authentication for command-line publishing uses a Personal Access Token **(classic)**. Do not document a fine-grained `packages:write` token as a replacement for this GHCR login flow.

## Step 1 — Log in to GHCR for manual publishing

Store the classic PAT in an environment variable instead of placing it directly in shell history:

```bash
echo "$PAT" | docker login ghcr.io -u dangkhoa2016 --password-stdin
```

Never commit or bake the PAT into the Docker image.

> If publishing with GitHub Actions from the repository itself, prefer the workflow's `GITHUB_TOKEN`; a personal PAT is normally unnecessary for that workflow.

## Step 2 — Create a multi-architecture builder

Create the builder once:

```bash
docker buildx create --name multiarch --driver docker-container --use
docker buildx inspect --bootstrap
```

If `multiarch` already exists, reuse it:

```bash
docker buildx use multiarch
docker buildx inspect --bootstrap
```

### QEMU / emulation

On **Docker Desktop**, manual QEMU installation is normally not required.

On **Linux Docker Engine**, if the builder cannot build `linux/arm64` from an x86-64 host (or vice versa), install binfmt/QEMU and then bootstrap the builder again:

```bash
docker run --privileged --rm tonistiigi/binfmt --install arm64
docker buildx inspect --bootstrap
```

Check the builder's supported platforms:

```bash
docker buildx inspect
```

The platform list should include both `linux/amd64` and `linux/arm64`.

## Step 3 — Build and push the image

Build from a clean `main` checkout whose exact revision has passed CI:

```bash
REPOSITORY="https://github.com/dangkhoa2016/JSON-API-Server-With-Dashboard-UI"

docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --label "org.opencontainers.image.source=$REPOSITORY" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" \
  -t ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest \
  --push .
```

Notes:

- `--push` publishes the multi-platform manifest directly; no separate `docker tag` or `docker push` is required.
- Docker will pull the correct architecture automatically when a user pulls the tag.
- The OCI `org.opencontainers.image.source` label associates the image metadata with the source repository and makes the published artifact easier to trace.
- The `node:26-alpine` official image is multi-architecture. The application and all native dependencies (such as `@node-rs/argon2`) must still build successfully for every platform you publish.
- Add `--provenance=false` only if downstream tooling specifically cannot handle build attestations. Otherwise leave the default provenance behaviour enabled.

## Step 4 — Verify the published multi-platform manifest

Do not assume a push produced both architectures. Inspect the published tag:

```bash
docker buildx imagetools inspect \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
```

The result should contain both:

```text
linux/amd64
linux/arm64
```

You can also explicitly test pulls for each architecture on a machine with suitable native support or emulation:

```bash
docker pull --platform linux/amd64 \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest

docker pull --platform linux/arm64 \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
```

## Step 5 — Make the GHCR package public

When a GHCR package is published for the first time, its default visibility is **private**. Change it to **Public** before expecting anonymous users to pull it.

In GitHub:

1. Open the package page for `json-api-server-with-dashboard-ui`.
2. Open **Package settings**.
3. Under **Danger Zone**, choose **Change visibility**.
4. Change the package to **Public**.
5. Confirm the visibility change.

A public GHCR container package can be pulled anonymously, so end users do not need a GitHub account, PAT, or `docker login` just to run the image.

After making the package public, verify anonymously from a logged-out Docker client:

```bash
docker logout ghcr.io 2>/dev/null || true
docker pull ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
```

## Step 6 — Run the image

For the widest cross-platform compatibility, prefer `--env-file` over shell-specific inline environment-variable syntax. It works consistently with Docker CLI on Linux, macOS, Windows PowerShell, WSL, and other common environments.

### Required environment variables

| Variable         | Purpose                                                                            |
| ---------------- | ---------------------------------------------------------------------------------- |
| `APP_SECRET`     | Application secret used for HMAC session signing                                   |
| `ADMIN_PASSWORD` | Password for admin login (hashed with Argon2 on first seed)                        |
| `CORS_ORIGINS`   | Comma-separated allowed origins (required in production; wildcard `*` is rejected) |

### Optional environment variables

| Variable                                                                  | Default                | Purpose                                                            |
| ------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| `ADMIN_USERNAME`                                                          | `admin`                | Username for admin login                                           |
| `DATABASE_URL`                                                            | `file:./data/local.db` | libSQL connection string (local file validated; remote deployments need compatibility checks)              |
| `PORT`                                                                    | `3000`                 | Server listen port                                                 |
| `SKIP_SEED`                                                               | `false`                | Set to `true` to skip database preparation. Supply a migrated database.               |
| `SEED_DATA_ON_STARTUP` | `false` | Opt into sample data only when all resource tables are empty. |
| `REDIS_ENABLED`                                                           | `false`                | Enable Redis-backed rate limiting                                  |
| `REDIS_URL` / `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` / `REDIS_DB`               | —                      | Redis connection settings                                          |
| `CACHE_ENABLED` / `CACHE_TTL_SECONDS`                                     | `false` / `300`        | Optional response caching                                          |
| `RATE_LIMIT_ENABLED` / `RATE_LIMIT_MAX_REQUESTS` / `RATE_LIMIT_WINDOW_MS` | —                      | Rate-limit tuning                                                  |
| `TRUSTED_PROXY_CIDRS`                                                     | —                      | Comma-separated trusted proxy CIDR ranges for client IP resolution |

### Generate an application secret

Use the host's OpenSSL:

```bash
openssl rand -hex 64
```

Or the Node image itself, so the host does not need OpenSSL:

```bash
docker run --rm node:26-alpine \
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value into a local environment file that is **not committed**.

### Run with a local SQLite database

Create `.env.production.local`:

```dotenv
APP_SECRET=replace-with-a-random-secret
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me
CORS_ORIGINS=https://your-frontend.example.com
```

Run:

```bash
docker run -d \
  --name json-api-server \
  --env-file .env.production.local \
  -p 3000:3000 \
  -v json_api_storage:/app/data \
  ghcr.io/dangkhoa2016/json-api-server-with-dashboard-ui:latest
```

The SQLite database files live in `/app/data` inside the container. The named volume keeps them across container recreation.

### Docker hosting platforms

Use the same Dockerfile on a local host, ModelScope Studios, or Hugging Face Spaces. Set `PORT` to the port configured for the platform's ingress (for example, `7860`); the Docker health check follows `PORT`. The default remains `3000`.

Set `CORS_ORIGINS` to the explicit HTTPS origin of your deployment. Supply `APP_SECRET` and `ADMIN_PASSWORD` through the hosting platform's secrets configuration, not in the repository. Keep `DATABASE_URL=file:./data/local.db` on a writable local filesystem unless another storage backend has been validated.

For persistent data, mount storage with SQLite-compatible file locking and synchronization at `/app/data`. Object-storage-backed mounts (such as OSSFS) must not be assumed to support a live SQLite database or its journal files. Verify persistence after restart and container replacement before relying on it. Without qualified persistent storage, treat the deployment as a disposable demo and keep independent backups of important data.

### Docker Compose

`docker-compose.yml` in the repository root documents both options: pull the pre-built image from GitHub Packages or build from local source.

### Verify

```bash
curl -s http://localhost:3000/api/health
```

Expected result: HTTP `200 OK`.

Then sign in to the dashboard with the configured admin credentials.

## Recommended — Publish with GitHub Actions

Use the [Publish Docker images workflow](../.github/workflows/publish-docker-images.yml) with the repository's `GITHUB_TOKEN`. A push to `main` runs CI without automatically publishing an image. After CI passes for the exact commit on `main`, the repository owner can dispatch the workflow from the Actions tab. The workflow rejects revisions that are no longer the main HEAD or lack a matching successful CI run, before logging in to GHCR.

The workflow builds a multi-platform manifest, applies the `latest`, `v1`, `latest-<SHA7>` and architecture aliases, and verifies the digest and OCI metadata. Confirm Public package visibility if anonymous pulls are required.

## Troubleshooting

- **`exec format error` on an ARM machine** — inspect the GHCR manifest. The tag may contain only `linux/amd64`; republish with both `linux/amd64` and `linux/arm64`.
- **401 Unauthorized on `docker pull`** — verify the GHCR package is actually Public. Public Container registry packages support anonymous pulls.
- **The public repository is visible but `docker pull` still requires authentication** — repository visibility and package visibility are separate concepts. Check the package's own settings.
- **`arm64` build is slow on an x86-64 builder** — QEMU emulation is slower than a native ARM64 builder. This is expected.
- **Build works on `amd64` but fails on `arm64`** — inspect native gems, OS packages, and any precompiled binaries. A multi-architecture base image alone does not guarantee every application dependency (such as `@node-rs/argon2`) supports every architecture.
- **Builder does not list `linux/arm64`** — on Linux Engine, install binfmt/QEMU and rerun `docker buildx inspect --bootstrap`. Docker Desktop normally handles this automatically.
- **Windows user cannot run the image as a native Windows container** — this project publishes Linux containers. Windows users should run Docker Desktop/WSL2 in Linux container mode.

## Official references

- Docker multi-platform builds: https://docs.docker.com/build/building/multi-platform/
- Docker multi-platform GitHub Actions: https://docs.docker.com/build/ci/github-actions/multi-platform/
- GitHub Container registry: https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-container-registry
- GitHub package permissions and visibility: https://docs.github.com/packages/learn-github-packages/about-permissions-for-github-packages
- GitHub Actions Docker publishing: https://docs.github.com/actions/guides/publishing-docker-images
- Node.js Docker official images: https://hub.docker.com/_/node
