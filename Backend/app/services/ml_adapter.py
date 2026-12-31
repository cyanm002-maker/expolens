"""ML model inference adapter with graceful physics-heuristic fallback."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import sys
from typing import Any

import numpy as np
import torch

from app.schemas.target import (
    ModelSource,
    TargetClassification,
    TargetStatus,
    TransitGeometry,
    VettingCheck,
)

from .bls_service import BLSResult


@dataclass
class MLScoreResult:
    """Normalized candidate classification and probability breakdown."""

    model_source: ModelSource
    classification: TargetClassification
    status: TargetStatus
    status_label: str
    confidence: float
    eb_prob: float
    other_prob: float
    gradcam: dict[str, list[float]] | None = None


def _status_label_for(status: TargetStatus) -> str:
    return {
        "confirmed": "HIGH-PRIORITY CANDIDATE",
        "review": "NEEDS REVIEW",
        "warn": "LIKELY FALSE POSITIVE",
    }[status]


class MLClassifierAdapter:
    """Load teammates' ML checkpoint when available, else run deterministic fallback."""

    def __init__(
        self,
        checkpoint_path: Path | None = None,
        config_path: Path | None = None,
    ) -> None:
        self.checkpoint_path = Path(checkpoint_path) if checkpoint_path else None
        self.config_path = Path(config_path) if config_path else None
        self.model: torch.nn.Module | None = None
        self.task_mode: str = "binary"
        self.model_name: str = "heuristic_fallback"
        self.is_model_loaded: bool = False
        self._load_checkpoint_if_available()

    def _ensure_ml_on_path(self) -> Path | None:
        repo_root = Path(__file__).resolve().parents[3]
        ml_dir = repo_root / "ML"
        if ml_dir.exists() and str(ml_dir) not in sys.path:
            sys.path.insert(0, str(ml_dir))
        return ml_dir if ml_dir.exists() else None

    def _load_checkpoint_if_available(self) -> None:
        if self.checkpoint_path is None or not self.checkpoint_path.exists():
            return
        try:
            self._ensure_ml_on_path()
            from src.models.cnn_transformer import build_model

            ckpt = torch.load(self.checkpoint_path, map_location="cpu", weights_only=False)
            cfg: dict[str, Any] = ckpt["config"]
            model_name = str(ckpt.get("model_name", cfg.get("model", {}).get("name", "cnn_transformer")))
            model = build_model(cfg, model_name_override=model_name)
            model.load_state_dict(ckpt["model_state_dict"])
            model.eval()

            self.model = model
            self.task_mode = str(cfg.get("data", {}).get("task_mode", "binary"))
            self.model_name = model_name
            self.is_model_loaded = True
        except Exception:
            self.model = None
            self.is_model_loaded = False

    def score(
        self,
        global_view: np.ndarray,
        local_view: np.ndarray,
        bls: BLSResult,
        checks: list[VettingCheck],
        geom: TransitGeometry,
    ) -> MLScoreResult:
        """Score a candidate from dual-view arrays + physics vetting signals."""
        if self.is_model_loaded and self.model is not None:
            return self._score_pytorch(global_view, local_view, geom)
        return self._score_heuristic(bls, checks, geom)

    def _score_pytorch(
        self,
        global_view: np.ndarray,
        local_view: np.ndarray,
        geom: TransitGeometry,
    ) -> MLScoreResult:
        assert self.model is not None
        g_t = torch.from_numpy(np.asarray(global_view, dtype=np.float32)).unsqueeze(0).unsqueeze(0)
        l_t = torch.from_numpy(np.asarray(local_view, dtype=np.float32)).unsqueeze(0).unsqueeze(0)

        with torch.no_grad():
            logits = self.model(g_t, l_t)
            if self.task_mode == "binary":
                planet_prob = float(torch.sigmoid(logits.squeeze()).item())
                fp_prob = 1.0 - planet_prob
                eb_ratio = 0.72 if (geom.oddEvenSigma > 2.5 or "V" in geom.morphology) else 0.55
                eb_prob = round(fp_prob * eb_ratio * 100.0, 2)
                other_prob = round(fp_prob * (1.0 - eb_ratio) * 100.0, 2)
                confidence = round(planet_prob * 100.0, 2)
                if planet_prob >= 0.85:
                    status: TargetStatus = "confirmed"
                    classification: TargetClassification = "Planet candidate"
                elif planet_prob >= 0.5:
                    status = "review"
                    classification = "Planet candidate"
                else:
                    status = "warn"
                    classification = "Eclipsing binary" if eb_prob >= other_prob else "Likely false positive"
            else:
                probs = torch.softmax(logits[0], dim=-1).cpu().numpy()
                planet_prob = float(probs[0])
                eb_prob = round(float(probs[1]) * 100.0, 2) if len(probs) > 1 else 0.0
                other_prob = round(float(probs[2]) * 100.0, 2) if len(probs) > 2 else 0.0
                top_idx = int(np.argmax(probs))
                confidence = round(planet_prob * 100.0, 2)
                if top_idx == 0:
                    classification = "Planet candidate"
                    status = "confirmed" if planet_prob >= 0.85 else "review"
                elif top_idx == 1:
                    classification = "Eclipsing binary"
                    status = "warn"
                else:
                    classification = "Likely false positive"
                    status = "warn"

        gradcam: dict[str, list[float]] | None = None
        try:
            self._ensure_ml_on_path()
            from src.models.gradcam import compute_dual_view_gradcam

            cams = compute_dual_view_gradcam(self.model, g_t, l_t)
            gradcam = {
                "global": [round(float(v), 4) for v in cams["global_cam"][::10]],
                "local": [round(float(v), 4) for v in cams["local_cam"]],
            }
        except Exception:
            gradcam = None

        return MLScoreResult(
            model_source="pytorch_checkpoint",
            classification=classification,
            status=status,
            status_label=_status_label_for(status),
            confidence=confidence,
            eb_prob=eb_prob,
            other_prob=other_prob,
            gradcam=gradcam,
        )

    @staticmethod
    def _score_heuristic(
        bls: BLSResult,
        checks: list[VettingCheck],
        geom: TransitGeometry,
    ) -> MLScoreResult:
        fail_count = sum(1 for c in checks if c.status == "fail")
        warn_count = sum(1 for c in checks if c.status == "warn")
        review_count = sum(1 for c in checks if c.status == "review")

        sec_failed = any("secondary" in c.name.lower() and c.status in {"fail", "warn"} for c in checks)
        oe_failed = any("odd" in c.name.lower() and c.status in {"fail", "warn"} for c in checks)
        morph_failed = any("morphology" in c.name.lower() and c.status == "fail" for c in checks)

        snr_term = min(1.0, max(0.0, (bls.snr - 4.0) / 14.0))
        base_score = 0.55 + 0.41 * snr_term
        penalty = 0.30 * fail_count + 0.16 * warn_count + 0.04 * review_count
        if geom.oddEvenSigma > 3.0:
            penalty += 0.15
        if geom.impactParameter >= 0.85:
            penalty += 0.08

        planet_prob = float(np.clip(base_score - penalty, 0.03, 0.98))
        fp_prob = 1.0 - planet_prob
        eb_share = 0.78 if (sec_failed or oe_failed or morph_failed) else 0.45
        eb_prob = round(fp_prob * eb_share * 100.0, 1)
        other_prob = round(fp_prob * (1.0 - eb_share) * 100.0, 1)
        confidence = round(planet_prob * 100.0, 1)

        if fail_count > 0 or warn_count >= 2 or planet_prob < 0.5:
            status: TargetStatus = "warn"
            classification: TargetClassification = (
                "Eclipsing binary" if (sec_failed or oe_failed or morph_failed) else "Likely false positive"
            )
        elif review_count > 0 or planet_prob < 0.85:
            status = "review"
            classification = "Planet candidate"
        else:
            status = "confirmed"
            classification = "Planet candidate"

        return MLScoreResult(
            model_source="heuristic_fallback",
            classification=classification,
            status=status,
            status_label=_status_label_for(status),
            confidence=confidence,
            eb_prob=eb_prob,
            other_prob=other_prob,
            gradcam=None,
        )
