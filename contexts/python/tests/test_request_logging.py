import json
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI, Response
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.middleware.request_logging import RequestLoggingMiddleware


@pytest.mark.parametrize("status", [200, 201, 404, 429, 500])
async def test_http_log(status, capsys):
    api = FastAPI()

    @api.post("/example")
    async def route():
        return Response(status_code=status)

    api.add_middleware(RequestLoggingMiddleware)
    async with AsyncClient(transport=ASGITransport(app=api), base_url="http://test") as client:
        response = await client.post(
            "/example?token=query-marker",
            headers={"Authorization": "header-marker"},
            content="body-marker",
        )

    assert response.status_code == status
    output = capsys.readouterr().out.strip()
    entry = json.loads(output)
    assert entry == {
        "event": "http_request",
        "method": "POST",
        "path": "/example",
        "status": status,
        "duration_ms": entry["duration_ms"],
    }
    assert entry["duration_ms"] >= 0
    assert "marker" not in output


async def test_disabled(capsys):
    inner = AsyncMock()
    middleware = RequestLoggingMiddleware(inner, enabled=False)
    scope = {"type": "http"}
    receive, send = AsyncMock(), AsyncMock()
    await middleware(scope, receive, send)
    inner.assert_awaited_once_with(scope, receive, send)
    assert capsys.readouterr().out == ""


async def test_non_http(capsys):
    inner = AsyncMock()
    middleware = RequestLoggingMiddleware(inner)
    scope = {"type": "lifespan"}
    receive, send = AsyncMock(), AsyncMock()
    await middleware(scope, receive, send)
    inner.assert_awaited_once_with(scope, receive, send)
    assert capsys.readouterr().out == ""


async def test_exception_is_logged_and_propagated(capsys):
    inner = AsyncMock(side_effect=RuntimeError("fixture"))
    middleware = RequestLoggingMiddleware(inner)
    scope = {"type": "http", "method": "GET", "path": "/fail"}
    with pytest.raises(RuntimeError, match="fixture"):
        await middleware(scope, AsyncMock(), AsyncMock())
    assert json.loads(capsys.readouterr().out)["status"] == 500


def test_application_registers_middleware():
    assert any(item.cls is RequestLoggingMiddleware for item in app.user_middleware)
