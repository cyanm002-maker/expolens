"""ARQ + Redis distributed worker and Pub/Sub event bridge."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, AsyncIterator
from uuid import uuid4

from app.config import get_settings
from app.db.base import AppStore, create_store
from app.schemas.analysis import AnalysisJobResponse, AnalysisRequest, JobStatusResponse
from app.services.ml_adapter import MLClassifierAdapter
from app.services.pipeline import AnalysisPipeline
from app.services.target_resolver import resolve_target

from .base import PipelineEvent


def _channel_for(job_id: str) -> str:
    return f"exolens:job:{job_id}"


async def run_analysis_job(ctx: dict[str, Any], job_id: str, request_data: dict[str, Any]) -> str:
    """ARQ worker function executing AnalysisPipeline and publishing events to Redis."""
    settings = get_settings()
    store = ctx.get("store") or create_store(settings)
    adapter = ctx.get("adapter") or MLClassifierAdapter(settings.ml_checkpoint_path, settings.ml_config_path)
    pipeline = AnalysisPipeline(settings=settings, store=store, adapter=adapter)
    redis = ctx["redis"]
    request = AnalysisRequest.model_validate(request_data)
    resolved = resolve_target(request.query, mission=request.mission, quarter=request.quarter)

    async def _emit(ev: PipelineEvent) -> None:
        await store.upsert_job(
            JobStatusResponse(
                jobId=job_id,
                query=request.query,
                mission=resolved.mission,
                quarter=resolved.quarter,
                stage=ev.stage,
                progress=ev.progress,
                message=ev.message,
                targetId=ev.targetId,
                error=ev.error,
                updatedAt=ev.timestamp,
            )
        )
        await redis.publish(_channel_for(job_id), ev.model_dump_json())

    try:
        record = await pipeline.run(request, emit=_emit, job_id=job_id)
        return record.id
    except Exception as exc:
        err_ev = PipelineEvent(
            jobId=job_id,
            stage="error",
            progress=100,
            message=str(exc),
            targetId=resolved.id,
            error=str(exc),
            timestamp=datetime.now(timezone.utc).isoformat(),
        )
        await _emit(err_ev)
        return ""


class ArqRunner:
    """JobRunner backed by ARQ Redis queue and Redis Pub/Sub."""

    def __init__(self, redis_url: str, store: AppStore, pipeline: AnalysisPipeline) -> None:
        self.redis_url = redis_url
        self.store = store
        self.pipeline = pipeline
        self._pool: Any = None

    async def _get_pool(self) -> Any:
        if self._pool is None:
            from arq import create_pool
            from arq.connections import RedisSettings

            self._pool = await create_pool(RedisSettings.from_dsn(self.redis_url))
        return self._pool

    async def enqueue(self, request: AnalysisRequest) -> AnalysisJobResponse:
        job_id = uuid4().hex[:12]
        resolved = resolve_target(request.query, mission=request.mission, quarter=request.quarter)
        await self.store.upsert_job(
            JobStatusResponse(
                jobId=job_id,
                query=request.query,
                mission=resolved.mission,
                quarter=resolved.quarter,
                stage="queued",
                progress=0,
                message="Queued in Redis ARQ worker",
                targetId=resolved.id,
            )
        )
        pool = await self._get_pool()
        await pool.enqueue_job("run_analysis_job", job_id, request.model_dump())
        return AnalysisJobResponse(
            jobId=job_id,
            status="queued",
            targetId=resolved.id,
            streamUrl=f"/api/analysis/jobs/{job_id}/stream",
            wsUrl=f"/api/analysis/jobs/{job_id}/ws",
        )

    async def subscribe(self, job_id: str) -> AsyncIterator[PipelineEvent]:
        import redis.asyncio as aioredis

        client = aioredis.from_url(self.redis_url)
        pubsub = client.pubsub()
        await pubsub.subscribe(_channel_for(job_id))
        try:
            existing = await self.store.get_job(job_id)
            if existing is not None and existing.stage in {"done", "error"}:
                yield PipelineEvent(
                    jobId=job_id,
                    stage=existing.stage,
                    progress=existing.progress,
                    message=existing.message,
                    targetId=existing.targetId,
                    error=existing.error,
                )
                return

            async for message in pubsub.listen():
                if message.get("type") != "message":
                    continue
                raw = message["data"]
                text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
                ev = PipelineEvent.model_validate_json(text)
                yield ev
                if ev.stage in {"done", "error"}:
                    return
        finally:
            await pubsub.unsubscribe(_channel_for(job_id))
            await pubsub.aclose()
            await client.aclose()

    async def close(self) -> None:
        if self._pool is not None:
            await self._pool.aclose()
            self._pool = None


def _worker_redis_settings() -> Any:
    from arq.connections import RedisSettings

    dsn = get_settings().redis_url
    return RedisSettings.from_dsn(dsn) if dsn else RedisSettings()


class WorkerSettings:
    """ARQ WorkerSettings entrypoint (`arq app.workers.arq_worker.WorkerSettings`)."""

    functions = [run_analysis_job]
    redis_settings = _worker_redis_settings()

    @staticmethod
    async def on_startup(ctx: dict[str, Any]) -> None:
        settings = get_settings()
        ctx["store"] = create_store(settings)
        ctx["adapter"] = MLClassifierAdapter(settings.ml_checkpoint_path, settings.ml_config_path)

    @staticmethod
    async def on_shutdown(ctx: dict[str, Any]) -> None:
        store = ctx.get("store")
        if store is not None:
            await store.close()
