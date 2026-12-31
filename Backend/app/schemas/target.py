"""Target, stellar context, Gaia DR3, and physics vetting schemas."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field

MissionName = Literal["Kepler", "TESS", "K2"]
TargetStatus = Literal["confirmed", "review", "warn"]
TargetClassification = Literal[
    "Planet candidate",
    "Likely false positive",
    "Eclipsing binary",
]
VettingStatus = Literal["pass", "review", "warn", "fail"]
ModelSource = Literal["pytorch_checkpoint", "heuristic_fallback"]


class TransitGeometry(BaseModel):
    """Phase-folded transit geometry and odd/even depth summary."""

    impactParameter: float
    aOverRstar: float
    morphology: str
    oddDepthPpm: float
    evenDepthPpm: float
    oddEvenSigma: float


class GaiaDR3Info(BaseModel):
    """Gaia DR3 astrometric cross-match telemetry."""

    sourceId: str
    ruwe: float | None = None
    parallaxMas: float | None = None
    properMotionMasYr: float | None = None
    crowding: float
    status: Literal["verified", "review", "warn"]
    note: str


class FlareEvent(BaseModel):
    """Cached or detected stellar flare metadata."""

    id: str
    peakBtjd: float
    durationMin: float
    amplitudePpm: float
    energyErg: str
    classification: str


class StellarContext(BaseModel):
    """Host star parameters and habitable-zone orbital bounds."""

    spectralType: str
    teffK: int | float
    radiusSolar: float
    massSolar: float
    logG: float
    metallicity: float
    distanceLy: float
    magnitude: float
    hzInnerAu: float
    hzOuterAu: float
    semiMajorAu: float
    insolationEarth: float | None = None


class VettingCheck(BaseModel):
    """Single automated astrophysical false-positive check."""

    name: str
    detail: str
    status: VettingStatus
    label: Literal["PASS", "REVIEW", "WARN", "FAIL"]


class TargetSummary(BaseModel):
    """Lightweight target summary for catalog listing and search."""

    id: str
    name: str
    catalogId: str
    mission: MissionName
    quarter: str
    quarterShort: str
    status: TargetStatus
    statusLabel: str
    classification: TargetClassification
    confidence: float
    ebProb: float
    otherProb: float
    period: float
    depthPpm: float
    durationHours: float
    radiusEarth: float
    eqTempK: int | float
    snr: float
    summary: str
    modelSource: ModelSource = "heuristic_fallback"
    updatedAt: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class TargetRecord(TargetSummary):
    """Full target telemetry matching Frontend/src/data/targets.js and docs/Frontend.md."""

    periodErr: float
    depthErr: float
    durationErr: float
    radiusErr: float
    eqTempErr: int | float
    t0: float = 0.0
    coords: str
    seed: int | None = None
    transitGeometry: TransitGeometry
    gaiaDr3: GaiaDR3Info
    flares: list[FlareEvent] = Field(default_factory=list)
    stellar: StellarContext
    vetting: list[VettingCheck]
    gradcam: dict[str, list[float]] | None = None
