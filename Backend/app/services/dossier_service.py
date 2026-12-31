"""Publication-style candidate dossier compiler (HTML / WeasyPrint PDF / JSON)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Literal

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.schemas.target import TargetRecord

_TEMPLATES_DIR = Path(__file__).resolve().parents[1] / "templates"
_JINJA_ENV = Environment(
    loader=FileSystemLoader(str(_TEMPLATES_DIR)),
    autoescape=select_autoescape(["html", "xml"]),
)


@dataclass
class DossierOutput:
    """Serialized dossier bytes, content type, filename, and fallback flag."""

    content: bytes
    media_type: str
    filename: str
    fallback_used: bool = False


def _render_pdf_bytes(html_str: str) -> bytes:
    from weasyprint import HTML

    return bytes(HTML(string=html_str).write_pdf())


def weasyprint_available() -> bool:
    """Probe whether WeasyPrint and its native GTK/Pango libraries can render PDF."""
    try:
        _render_pdf_bytes("<html><body><p>ok</p></body></html>")
        return True
    except Exception:
        return False


def _build_svg_polyline(folded_bins: list[dict[str, Any]] | None) -> str:
    if not folded_bins:
        return ""
    phases = [float(b["phase"]) for b in folded_bins]
    fluxes = [float(b["flux"]) for b in folded_bins]
    if len(phases) < 2:
        return ""
    p_min, p_max = min(phases), max(phases)
    f_min, f_max = min(fluxes), max(fluxes)
    p_span = max(p_max - p_min, 1e-6)
    f_span = max(f_max - f_min, 10.0)

    pts: list[str] = []
    for p, f in zip(phases, fluxes):
        x = 20.0 + ((p - p_min) / p_span) * 560.0
        y = 115.0 - ((f - f_min) / f_span) * 95.0
        pts.append(f"{x:.1f},{y:.1f}")
    return " ".join(pts)


def compile_dossier(
    target: TargetRecord,
    fmt: Literal["pdf", "html", "json"] = "pdf",
    trial_period: float | None = None,
    folded_bins: list[dict[str, Any]] | None = None,
) -> DossierOutput:
    """Compile a candidate vetting dossier in JSON, HTML, or PDF (with HTML fallback)."""
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    effective_trial = float(trial_period) if trial_period is not None else float(target.period)

    if fmt == "json":
        payload = {
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "source": f"ExoLens Backend ({target.modelSource})",
            "target": target.name,
            "catalogId": target.catalogId,
            "mission": target.mission,
            "quarter": target.quarter,
            "classification": {
                "label": target.classification,
                "statusLabel": target.statusLabel,
                "confidencePercent": target.confidence,
                "ebProbabilityPercent": target.ebProb,
                "otherProbabilityPercent": target.otherProb,
            },
            "parameters": {
                "orbitalPeriodDays": target.period,
                "trialPeriodDays": effective_trial,
                "transitDepthPpm": target.depthPpm,
                "transitDurationHours": target.durationHours,
                "estimatedRadiusEarth": target.radiusEarth,
                "equilibriumTempK": target.eqTempK,
                "snr": target.snr,
            },
            "transitGeometry": target.transitGeometry.model_dump(),
            "gaiaDr3": target.gaiaDr3.model_dump(),
            "flares": [f.model_dump() for f in target.flares],
            "vettingChecks": [v.model_dump() for v in target.vetting],
            "stellarContext": target.stellar.model_dump(),
            "notes": [
                "Candidate vetting report only; does not constitute planet confirmation.",
                "Astrometry cross-matched with Gaia DR3 (Gaia DR4 noted as future upgrade).",
            ],
        }
        return DossierOutput(
            content=json.dumps(payload, indent=2).encode("utf-8"),
            media_type="application/json",
            filename=f"{target.id}-dossier.json",
            fallback_used=False,
        )

    template = _JINJA_ENV.get_template("dossier.html.j2")
    html_str = template.render(
        target=target,
        generated_at=generated_at,
        trial_period=effective_trial,
        svg_polyline=_build_svg_polyline(folded_bins),
    )

    if fmt == "html":
        return DossierOutput(
            content=html_str.encode("utf-8"),
            media_type="text/html",
            filename=f"{target.id}-dossier.html",
            fallback_used=False,
        )

    try:
        pdf_bytes = _render_pdf_bytes(html_str)
        return DossierOutput(
            content=pdf_bytes,
            media_type="application/pdf",
            filename=f"{target.id}-dossier.pdf",
            fallback_used=False,
        )
    except (OSError, ImportError, RuntimeError):
        return DossierOutput(
            content=html_str.encode("utf-8"),
            media_type="text/html",
            filename=f"{target.id}-dossier.html",
            fallback_used=True,
        )
