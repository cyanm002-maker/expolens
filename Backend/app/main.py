"""FastAPI application factory, lifespan wiring, and error handlers."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.router import api_router
from app.config import Settings, get_settings
from app.db.base import create_store
from app.services.dossier_service import weasyprint_available
from app.services.ml_adapter import MLClassifierAdapter
from app.services.pipeline import AnalysisPipeline
from app.workers.base import create_job_runner
from scripts.seed_demo_stars import seed_demo_dataset


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the ExoLens FastAPI application."""
    cfg = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        store = create_store(cfg)
        adapter = MLClassifierAdapter(cfg.ml_checkpoint_path, cfg.ml_config_path)
        pipeline = AnalysisPipeline(settings=cfg, store=store, adapter=adapter)
        runner = create_job_runner(cfg, store, pipeline)

        app_instance.state.settings = cfg
        app_instance.state.store = store
        app_instance.state.adapter = adapter
        app_instance.state.pipeline = pipeline
        app_instance.state.runner = runner
        app_instance.state.weasyprint_available = weasyprint_available()

        existing = await store.list_targets()
        if not existing:
            await seed_demo_dataset(cfg.cache_dir, store, adapter=adapter)

        try:
            yield
        finally:
            await runner.close()
            await store.close()

    app = FastAPI(
        title="ExoLens Candidate Vetting API",
        version="0.1.0",
        description=(
            "FastAPI backend for space-telescope light-curve analysis, Astropy BLS search, "
            "physics vetting, Gaia DR3 cross-matching, ML scoring, and dossier export."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(HTTPException)
    async def _http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": str(exc.detail), "detail": exc.detail},
        )

    @app.exception_handler(RequestValidationError)
    async def _validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"error": "Request validation failed.", "detail": exc.errors()},
        )

    @app.exception_handler(Exception)
    async def _unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": "Internal server error.", "detail": str(exc)},
        )

    app.include_router(api_router)
    return app


app = create_app()
