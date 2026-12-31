"""Analysis request, job polling, light curve, and periodogram schemas."""

from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel, Field

from .common import PipelineStage
from .target import MissionName, TargetRecord


class AnalysisRequest(BaseModel):
    """Payload accepted by POST /api/analysis/run."""

    query: str = Field(min_length=1, max_length=128)
    mission: MissionName | None = None
    quarter: str | None = None
    sync: bool = False


class AnalysisJobResponse(BaseModel):
    """Immediate 202 response for asynchronous analysis jobs (or completed sync result)."""

    jobId: str
    status: PipelineStage
    targetId: str | None = None
    streamUrl: str
    wsUrl: str
    target: TargetRecord | None = None


class JobStatusResponse(BaseModel):
    """Job state stored in JobStore and returned by GET /api/analysis/jobs/{job_id}."""

    jobId: str
    query: str
    mission: MissionName | None = None
    quarter: str | None = None
    stage: PipelineStage
    progress: int = Field(ge=0, le=100, default=0)
    message: str = "Queued"
    targetId: str | None = None
    error: str | None = None
    updatedAt: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class LightCurvePoint(BaseModel):
    """Single phase-folded cadence observation."""

    phase: float
    flux: float


class LightCurveBin(BaseModel):
    """Phase-binned flux point with transit window indicator."""

    phase: float
    flux: float
    inTransit: bool


class LightCurveResponse(BaseModel):
    """Response contract for GET /api/targets/{id}/light-curve."""

    cadences: list[LightCurvePoint]
    bins: list[LightCurveBin]
    smearFactor: float | None = None


class PeriodogramPoint(BaseModel):
    """Single periodogram sample matching PeriodogramChart.tsx."""

    period: float
    power: float
    isPeak: bool


class OddEvenPoint(BaseModel):
    """Odd vs even transit phase sample matching TransitComparisonChart.tsx."""

    phase: float
    odd: float
    even: float


class ContinuousPoint(BaseModel):
    """Raw vs detrended time-series point matching FlareLightCurveChart.tsx."""

    time: float
    raw: float
    detrended: float
    flareId: str | None = None
