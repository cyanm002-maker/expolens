"""Asynchronous analysis submission, job status polling, and SSE/WS streaming."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response, WebSocket, WebSocketDisconnect, status
from fastapi.responses import StreamingResponse

from app.schemas.analysis import AnalysisJobResponse, AnalysisRequest, JobStatusResponse
from app.services.mast_fetcher import TargetFetchError

router = APIRouter(prefix="/analysis", tags=["analysis"])


@router.post("/run", response_model=AnalysisJobResponse)
async def run_analysis(
    payload: AnalysisRequest,
    request: Request,
    response: Response,
) -> AnalysisJobResponse:
    """Start a candidate vetting job (returns 202 async jobId, or 200 if sync=true)."""
    if payload.sync:
        pipeline = request.app.state.pipeline
        try:
            record = await pipeline.run(payload)
        except TargetFetchError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        return AnalysisJobResponse(
            jobId="sync",
            status="done",
            targetId=record.id,
            streamUrl="/api/analysis/jobs/sync/stream",
            wsUrl="/api/analysis/jobs/sync/ws",
            target=record,
        )

    runner = request.app.state.runner
    job_resp = await runner.enqueue(payload)
    response.status_code = status.HTTP_202_ACCEPTED
    return job_resp


@router.get("/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(job_id: str, request: Request) -> JobStatusResponse:
    """Poll current stage and status for a submitted analysis job."""
    store = request.app.state.store
    job = await store.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Job '{job_id}' not found.")
    return job


@router.get("/jobs/{job_id}/stream")
async def stream_job_sse(job_id: str, request: Request) -> StreamingResponse:
    """Stream Server-Sent Events (SSE) for pipeline progress."""
    store = request.app.state.store
    runner = request.app.state.runner
    job = await store.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Job '{job_id}' not found.")

    async def _event_gen():
        async for ev in runner.subscribe(job_id):
            yield f"event: {ev.stage}\ndata: {ev.model_dump_json()}\n\n"
            if ev.stage in {"done", "error"}:
                break

    return StreamingResponse(
        _event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.websocket("/jobs/{job_id}/ws")
async def stream_job_ws(websocket: WebSocket, job_id: str) -> None:
    """Stream pipeline progress events over WebSocket."""
    await websocket.accept()
    store = websocket.app.state.store
    runner = websocket.app.state.runner
    job = await store.get_job(job_id)
    if job is None:
        await websocket.send_json({"jobId": job_id, "stage": "error", "error": f"Job '{job_id}' not found."})
        await websocket.close(code=1008)
        return

    disconnected = False
    try:
        async for ev in runner.subscribe(job_id):
            await websocket.send_text(ev.model_dump_json())
            if ev.stage in {"done", "error"}:
                break
    except WebSocketDisconnect:
        disconnected = True
        return
    finally:
        if not disconnected:
            try:
                await websocket.close()
            except RuntimeError:
                pass
