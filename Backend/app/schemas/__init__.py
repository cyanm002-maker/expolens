"""Pydantic v2 request and response schemas for ExoLens."""

from .analysis import (
    AnalysisJobResponse,
    AnalysisRequest,
    ContinuousPoint,
    JobStatusResponse,
    LightCurveBin,
    LightCurvePoint,
    LightCurveResponse,
    OddEvenPoint,
    PeriodogramPoint,
)
from .auth import ALLOWED_ROLES, AuthResponse, LoginRequest, SignupRequest, UserProfile
from .common import ErrorResponse, HealthResponse, PipelineEvent, PipelineStage
from .target import (
    FlareEvent,
    GaiaDR3Info,
    StellarContext,
    TargetRecord,
    TargetSummary,
    TransitGeometry,
    VettingCheck,
)

__all__ = [
    "ALLOWED_ROLES",
    "AnalysisJobResponse",
    "AnalysisRequest",
    "AuthResponse",
    "ContinuousPoint",
    "ErrorResponse",
    "FlareEvent",
    "GaiaDR3Info",
    "HealthResponse",
    "JobStatusResponse",
    "LightCurveBin",
    "LightCurvePoint",
    "LightCurveResponse",
    "LoginRequest",
    "OddEvenPoint",
    "PeriodogramPoint",
    "PipelineEvent",
    "PipelineStage",
    "SignupRequest",
    "StellarContext",
    "TargetRecord",
    "TargetSummary",
    "TransitGeometry",
    "UserProfile",
    "VettingCheck",
]
