"""Health and runtime diagnostics endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.db.mongo import MongoStore
from app.schemas.common import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(request: Request) -> HealthResponse:
    """Return backend service status, active store/queue drivers, and ML/PDF readiness."""
    store = request.app.state.store
    runner = request.app.state.runner
    adapter = request.app.state.adapter
    targets = await store.list_targets()

    store_kind = "mongo" if isinstance(store, MongoStore) else "local"
    queue_kind = "local" if runner.__class__.__name__ == "LocalAsyncRunner" else "arq"

    return HealthResponse(
        status="ok",
        store=store_kind,
        queue=queue_kind,
        mlModelLoaded=bool(adapter.is_model_loaded),
        weasyprintPdfAvailable=bool(getattr(request.app.state, "weasyprint_available", False)),
        demoTargetsCount=len(targets),
    )
