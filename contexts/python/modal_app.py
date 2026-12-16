"""Modal wrapper for dangkhoa2016/Python-JSON-API-Server.

This file intentionally has a new filename and a new Modal App name so that
`modal serve` creates a new development endpoint instead of reusing the old
App/container identity.

Run from the repository root:

    modal serve modal_app.py
    modal deploy --strategy recreate --tag python-json-api-server-v1 modal_app.py

Revision: 2026-08-02
"""

import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

import modal

REVISION = "2026-08-02"

# A new App name produces a new Modal App identity and a new -dev URL.
APP_NAME = "python-json-api-server"

# Keep using the existing Secret and Volume so credentials and SQLite data are
# not lost merely because the wrapper/App name changed.
SECRET_NAME = "python-json-api-server-secrets"
VOLUME_NAME = "python-json-api-server-data"

DATABASE_MOUNT_PATH = "/data"
DATABASE_FILE = "/data/data.db"

# These paths are evaluated by the local Modal CLI while it prepares the Image.
SOURCE_ROOT = Path(__file__).resolve().parent
APP_SOURCE = SOURCE_ROOT / "app"
PUBLIC_SOURCE = SOURCE_ROOT / "public"

# The module is imported both locally and inside the remote Modal container.
# Only validate local repository files on the local side.
if modal.is_local():
    missing = [str(path) for path in (APP_SOURCE, PUBLIC_SOURCE) if not path.is_dir()]
    if missing:
        raise FileNotFoundError(
            "Missing project directories: "
            + ", ".join(missing)
            + ". Place this file in the repository root."
        )

app = modal.App(APP_NAME)

database_volume = modal.Volume.from_name(
    VOLUME_NAME,
    create_if_missing=True,
)

# Dependencies are explicit so pyproject.toml is not required in the remote
# container when Modal imports this wrapper.
PYTHON_DEPENDENCIES = (
    "fastapi>=0.115.0",
    "uvicorn[standard]>=0.34.0",
    "sqlalchemy[asyncio]>=2.0.0",
    "aiosqlite>=0.20.0",
    "redis[hiredis]>=5.0.0",
    "argon2-cffi>=23.1.0",
    "pydantic-settings>=2.0.0",
    "httpx>=0.27.0",
)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("redis-server")
    .pip_install(*PYTHON_DEPENDENCIES)
    # copy=True bakes these directories into a new Image layer.
    .add_local_dir(APP_SOURCE, "/root/app", copy=True)
    .add_local_dir(PUBLIC_SOURCE, "/root/public", copy=True)
)


@asynccontextmanager
async def local_redis():
    """Manage one private Redis process per ASGI lifespan."""
    enabled = os.environ.get("LOCAL_REDIS_ENABLED", "true")
    if enabled not in {"true", "false"}:
        raise ValueError("LOCAL_REDIS_ENABLED must be true or false")
    if (
        enabled == "false"
        or os.environ.get("REDIS_URL")
        or os.environ.get("REDIS_PASSWORD")
        or os.environ.get("REDIS_HOST", "127.0.0.1") not in {"127.0.0.1", "localhost", "::1"}
    ):
        yield
        return

    from redis.asyncio import Redis
    from redis.exceptions import RedisError

    port = int(os.environ.get("REDIS_PORT", "6379"))
    process = await asyncio.create_subprocess_exec(
        "redis-server",
        "--bind",
        "127.0.0.1",
        "-::1",
        "--port",
        str(port),
        "--protected-mode",
        "yes",
        "--save",
        "",
        "--appendonly",
        "no",
        "--daemonize",
        "no",
        "--dir",
        "/tmp",
    )
    try:
        probe = Redis(host="127.0.0.1", port=port, socket_timeout=0.5, socket_connect_timeout=0.5)
        try:
            for _ in range(10):
                if process.returncode is not None:
                    raise RuntimeError("Local Redis exited during startup")
                try:
                    if await asyncio.wait_for(probe.ping(), timeout=1):
                        break
                except (RedisError, TimeoutError):
                    pass
                await asyncio.sleep(1)
            else:
                raise RuntimeError("Local Redis readiness check failed")
        finally:
            await probe.aclose()
        print("Local Redis ready", flush=True)
        yield
    finally:
        if process.returncode is None:
            process.terminate()
            try:
                await asyncio.wait_for(process.wait(), timeout=5)
            except TimeoutError:
                process.kill()
                await process.wait()


@app.function(
    image=image,
    env={
        "APP_ENV": "production",
        "DB_PATH": DATABASE_FILE,
        "RATE_LIMIT_ENABLED": "true",
        "LOCAL_REDIS_ENABLED": "true",
        "HEADER_ADMIN_AUTHENTICATION": "Master-Admin-Token",
        "PYTHONUNBUFFERED": "1",
        "MODAL_WRAPPER_REVISION": REVISION,
    },
    volumes={DATABASE_MOUNT_PATH: database_volume},
    secrets=[modal.Secret.from_name(SECRET_NAME)],
    # SQLite uses one writable database file, so do not scale to multiple
    # containers that could write concurrently.
    max_containers=1,
    # Scale down after at most five idle minutes.
    scaledown_window=5 * 60,
    # Allow initial table creation and data seeding to finish.
    timeout=15 * 60,
)
@modal.concurrent(max_inputs=10)
@modal.asgi_app(label="python-json-api-server")
def web():
    print(f"Starting Python JSON API Server wrapper {REVISION}", flush=True)

    from app.main import app as fastapi_app

    original_lifespan = fastapi_app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(application):
        async with local_redis():
            async with original_lifespan(application) as state:
                yield state

    fastapi_app.router.lifespan_context = lifespan
    return fastapi_app
