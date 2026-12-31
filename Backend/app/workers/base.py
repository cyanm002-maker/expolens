"""JobRunner protocol, event schema, and runner factory."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import AsyncIterator, Protocol, runtime_checkable

from pydantic import BaseModel, Field

from app.config import Settings
from app.db.base import AppStore
from app.schemas.analysis import AnalysisJobResponse, AnalysisRequest
from app.schemas.common import PipelineStage
from app.services.pipeline import AnalysisPipeline


class PipelineEvent(BaseModel):
    """Real-time progress event delivered over SSE or WebSocket."""

    jobId: str
    stage: PipelineStage
    progress: int = 0
    message: str = ""
    targetId: str | None = None
    error: str | None = None
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@runtime_checkable
class JobRunner(Protocol):
    """Interface for enqueueing background analysis jobs and streaming progress."""

    async def enqueue(self, request: AnalysisRequest) -> AnalysisJobResponse: ...

    async def subscribe(self, job_id: str) -> AsyncIterator[PipelineEvent]: ...

    async def close(self) -> None: ...


def create_job_runner(
    settings: Settings,
    store: AppStore,
    pipeline: AnalysisPipeline,
) -> JobRunner:
    """Use ArqRunner when EXOLENS_REDIS_URL is configured, else LocalAsyncRunner."""
    if settings.redis_url:
        from .arq_worker import ArqRunner

        return ArqRunner(redis_url=settings.redis_url, store=store, pipeline=pipeline)
    from .local_runner import LocalAsyncRunner

    return LocalAsyncRunner(store=store, pipeline=pipeline)
