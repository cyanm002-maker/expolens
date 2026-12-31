"""Application configuration for the ExoLens backend."""

from __future__ import annotations

from functools import lru_cache
import logging
from pathlib import Path
import secrets

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[2]
_LOGGER = logging.getLogger(__name__)
_EPHEMERAL_AUTH_SECRET = secrets.token_urlsafe(32)


class Settings(BaseSettings):
    """Pydantic v2 settings loaded from environment variables or `.env`."""

    model_config = SettingsConfigDict(
        env_prefix="EXOLENS_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    mongodb_uri: str | None = None
    mongodb_db: str = "exolens"
    redis_url: str | None = None
    cache_dir: Path = _REPO_ROOT / "data" / "cache"
    ml_checkpoint_path: Path | None = _REPO_ROOT / "ML" / "artifacts" / "checkpoints" / "best.pt"
    ml_config_path: Path | None = _REPO_ROOT / "ML" / "configs" / "config.yaml"
    max_sectors: int = 4
    network_timeout_s: float = 15.0
    auth_secret: str = ""
    auth_token_ttl_s: int = 86400 * 7
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    @field_validator("auth_secret", mode="before")
    @classmethod
    def _ensure_auth_secret(cls, value: object) -> str:
        if isinstance(value, str) and value.strip():
            return value.strip()
        _LOGGER.warning("EXOLENS_AUTH_SECRET is not set; using ephemeral per-process signing secret.")
        return _EPHEMERAL_AUTH_SECRET

    @field_validator("mongodb_uri", "redis_url", mode="before")
    @classmethod
    def _empty_str_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("cache_dir", "ml_checkpoint_path", "ml_config_path", mode="before")
    @classmethod
    def _coerce_path(cls, value: object) -> object:
        if value is None or (isinstance(value, str) and not value.strip()):
            return None
        return Path(str(value))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
