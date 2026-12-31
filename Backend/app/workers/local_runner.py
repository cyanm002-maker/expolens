"""In-process asyncio background job runner with replayable SSE/WS event stream."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import AsyncIterator
from uuid import uuid4

from app.db.base import AppStore
from app.schemas.analysis import AnalysisJobResponse, AnalysisRequest, JobStatusResponse
from app.services.pipeline import AnalysisPipeline
from app.services.target_resolver import resolve_target

from .base import PipelineEvent


class LocalAsyncRunner:
    """Runs AnalysisPipeline in asyncio tasks and fans out PipelineEvents to subscribers."""

    def __init__(self, store: AppStore, pipeline: AnalysisPipeline) -> None:
        self.store = store
        self.pipeline = pipeline
        self._history: dict[str, list[PipelineEvent]] = {}
        self._queues: dict[str, list[asyncio.Queue[PipelineEvent]]] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}

    async def _publish(self, event: PipelineEvent) -> None:
        self._history.setdefault(event.jobId, []).append(event)
        for q in list(self._queues.get(event.jobId, [])):
            await q.put(event)

    async def enqueue(self, request: AnalysisRequest) -> AnalysisJobResponse:
        job_id = uuid4().hex[:12]
        resolved = resolve_target(request.query, mission=request.mission, quarter=request.quarter)
        initial = JobStatusResponse(
            jobId=job_id,
            query=request.query,
            mission=resolved.mission,
            quarter=resolved.quarter,
            stage="queued",
            progress=0,
            message="Queued for analysis",
            targetId=resolved.id,
        )
        await self.store.upsert_job(initial)
        await self._publish(
            PipelineEvent(
                jobId=job_id,
                stage="queued",
                progress=0,
                message="Queued for analysis",
                targetId=resolved.id,
            )
        )

        async def _worker() -> None:
            async def _emit(ev: PipelineEvent) -> None:
                await self.store.upsert_job(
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
                await self._publish(ev)

            try:
                await self.pipeline.run(request, emit=_emit, job_id=job_id)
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
                await self.store.upsert_job(
                    JobStatusResponse(
                        jobId=job_id,
                        query=request.query,
                        mission=resolved.mission,
                        quarter=resolved.quarter,
                        stage="error",
                        progress=100,
                        message=str(exc),
                        targetId=resolved.id,
                        error=str(exc),
                        updatedAt=err_ev.timestamp,
                    )
                )
                await self._publish(err_ev)

        task = asyncio.create_task(_worker())
        self._tasks[job_id] = task
        task.add_done_callback(lambda _: self._tasks.pop(job_id, None))

        return AnalysisJobResponse(
            jobId=job_id,
            status="queued",
            targetId=resolved.id,
            streamUrl=f"/api/analysis/jobs/{job_id}/stream",
            wsUrl=f"/api/analysis/jobs/{job_id}/ws",
        )

    async def subscribe(self, job_id: str) -> AsyncIterator[PipelineEvent]:
        queue: asyncio.Queue[PipelineEvent] = asyncio.Queue()
        self._queues.setdefault(job_id, []).append(queue)
        seen_count = 0
        try:
            history = list(self._history.get(job_id, []))
            for ev in history:
                seen_count += 1
                yield ev
                if ev.stage in {"done", "error"}:
                    return

            # If job completed in store before subscribe, synthesize terminal event
            if seen_count == 0:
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

            while True:
                ev = await queue.get()
                if ev in self._history.get(job_id, [])[:seen_count]:
                    continue
                yield ev
                if ev.stage in {"done", "error"}:
                    return
        finally:
            subs = self._queues.get(job_id, [])
            if queue in subs:
                subs.remove(queue)

    async def close(self) -> None:
        for task in list(self._tasks.values()):
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks.values(), return_exceptions=True)
        self._tasks.clear()
