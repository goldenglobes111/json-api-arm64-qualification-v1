import re

from pydantic import field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_ENV: str = "development"
    DEBUG_SQL: bool = False
    HTTP_LOG_ENABLED: bool = True
    PORT: int = 3000
    DB_PATH: str = "./storage/data.db"
    REDIS_URL: str | None = None
    REDIS_HOST: str = "127.0.0.1"
    REDIS_PORT: int = 6379
    REDIS_DB: int = 0
    REDIS_PASSWORD: str | None = None
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_MAX: int = 100
    RATE_LIMIT_WINDOW_MS: int = 60000
    ADMIN_KEY: str = ""
    HEADER_ADMIN_AUTHENTICATION: str = "Authorization"
    DEFAULT_PAGE_SIZE: int = 10
    MAX_PAGE_SIZE: int = 100
    MAX_BODY_SIZE: int = 1048576
    TRUSTED_PROXIES: list[str] = ["127.0.0.1", "::1"]
    SEED_API_BASE_URL: str = "https://jsonplaceholder.typicode.com"
    SEED_DATA_ON_STARTUP: bool = False
    SEED_TIMEOUT_SECONDS: float = 60.0

    @field_validator("HEADER_ADMIN_AUTHENTICATION")
    @classmethod
    def validate_admin_auth_header(cls, value: str) -> str:
        value = value or "Authorization"
        if not re.fullmatch(r"[A-Za-z][A-Za-z0-9-]*", value) or re.fullmatch(
            r"accept|accept-encoding|access-control-.*|connection|content-.*|cookie|host|"
            r"origin|referer|sec-.*|proxy-.*|transfer-encoding|upgrade|user-agent|"
            r"te|trailer|expect|date|dnt|keep-alive|via|set-cookie|range|x-http-method-override|"
            r"x-http-method|x-method-override|x-forwarded-.*|forwarded|x-real-ip",
            value,
            re.IGNORECASE,
        ):
            raise ValueError("Invalid HEADER_ADMIN_AUTHENTICATION")
        return value

    @property
    def rate_limit_window_sec(self) -> int:
        return -(-self.RATE_LIMIT_WINDOW_MS // 1000)

    @property
    def redis_opts(self) -> dict:
        if self.REDIS_URL:
            return {"url": self.REDIS_URL}
        return {
            "host": self.REDIS_HOST,
            "port": self.REDIS_PORT,
            "db": self.REDIS_DB,
            "password": self.REDIS_PASSWORD,
        }

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
