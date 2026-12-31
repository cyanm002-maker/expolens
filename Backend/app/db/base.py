"""Store protocol and factory for pluggable persistence."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from app.config import Settings
from app.schemas.analysis import JobStatusResponse
from app.schemas.auth import UserProfile
from app.schemas.target import TargetRecord


@runtime_checkable
class AppStore(Protocol):
    """Unified async persistence interface for targets, analysis jobs, and users."""

    async def upsert_target(self, target: TargetRecord) -> TargetRecord: ...

    async def get_target(self, target_id: str) -> TargetRecord | None: ...

    async def list_targets(
        self,
        q: str | None = None,
        status: str | None = None,
        mission: str | None = None,
    ) -> list[TargetRecord]: ...

    async def upsert_job(self, job: JobStatusResponse) -> JobStatusResponse: ...

    async def get_job(self, job_id: str) -> JobStatusResponse | None: ...

    async def create_user(self, user: UserProfile, password_hash: str = "") -> UserProfile: ...

    async def get_user_by_email(self, email: str) -> tuple[UserProfile, str] | None: ...

    async def close(self) -> None: ...


def create_store(settings: Settings) -> AppStore:
    """Create MongoStore when EXOLENS_MONGODB_URI is configured, else LocalStore."""
    if settings.mongodb_uri:
        from .mongo import MongoStore

        return MongoStore(uri=settings.mongodb_uri, db_name=settings.mongodb_db)
    from .local import LocalStore

    return LocalStore(base_dir=settings.cache_dir)
