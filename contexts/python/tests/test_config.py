from pathlib import Path

import pytest

from app.config import Settings


def test_example_env_loads_trusted_proxies(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TRUSTED_PROXIES", raising=False)
    example = Path(__file__).resolve().parents[1] / ".env.example"
    settings = Settings(_env_file=example)
    assert settings.TRUSTED_PROXIES == ["127.0.0.1", "::1"]


def test_demo_seed_is_disabled_by_default() -> None:
    settings = Settings(_env_file=None)
    assert settings.SEED_DATA_ON_STARTUP is False


def test_demo_seed_timeout_defaults_to_sixty_seconds() -> None:
    settings = Settings(_env_file=None)
    assert settings.SEED_TIMEOUT_SECONDS == 60.0


def test_demo_seed_settings_can_be_overridden(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEED_DATA_ON_STARTUP", "true")
    monkeypatch.setenv("SEED_TIMEOUT_SECONDS", "12.5")
    settings = Settings(_env_file=None)
    assert settings.SEED_DATA_ON_STARTUP is True
    assert settings.SEED_TIMEOUT_SECONDS == 12.5


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("", "Authorization"),
        ("X-Auth-Token", "X-Auth-Token"),
        ("Master-Admin-Token", "Master-Admin-Token"),
    ],
)
def test_admin_auth_header_config(
    monkeypatch: pytest.MonkeyPatch, value: str, expected: str
) -> None:
    monkeypatch.setenv("HEADER_ADMIN_AUTHENTICATION", value)
    assert Settings(_env_file=None).HEADER_ADMIN_AUTHENTICATION == expected


@pytest.mark.parametrize(
    "value",
    ["Bad Header", "X-Token\n", "Host", "Cookie", "Content-Type", "Sec-Token", "X-Forwarded-For"],
)
def test_invalid_admin_auth_header(monkeypatch: pytest.MonkeyPatch, value: str) -> None:
    from pydantic import ValidationError

    monkeypatch.setenv("HEADER_ADMIN_AUTHENTICATION", value)
    with pytest.raises(ValidationError, match="Invalid HEADER_ADMIN_AUTHENTICATION"):
        Settings(_env_file=None)
