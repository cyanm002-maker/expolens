"""Shared status, pipeline, health, and error schemas."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

PipelineStage = Literal[
    "queued",
    "fetching",
    "detrending",
    "searching",
    "classifying",
    "done",
    "error",
]


class PipelineEvent(BaseModel):
    """Progress event emitted over SSE and WebSocket streams."""

    jobId: str
    stage: PipelineStage
    progress: int = Field(ge=0, le=100)
    message: str
    targetId: str | None = None
    error: str | None = None


class HealthResponse(BaseModel):
    """Backend health and runtime mode diagnostics."""

    status: Literal["ok"] = "ok"
    store: Literal["mongo", "local"]
    queue: Literal["arq", "local"]
    mlModelLoaded: bool
    weasyprintPdfAvailable: bool
    demoTargetsCount: int = 0


class ErrorResponse(BaseModel):
    """Consistent error envelope compatible with frontend auth and UI alerts."""

    error: str
    detail: Any | None = None
