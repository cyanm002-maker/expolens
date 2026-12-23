"""Inference script and reusable predictor aligned with ExoLens frontend JSON contracts."""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import torch

from src.data.preprocess import create_global_local_views
from src.models.cnn_transformer import build_model
from src.models.gradcam import compute_dual_view_gradcam
from src.train import select_device

logger = logging.getLogger(__name__)


def load_lightcurve_file(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray | None]:
    """Load light curve arrays from .npz or .csv file."""
    suffix = path.suffix.lower()
    if suffix == ".npz":
        with np.load(path) as data:
            time_arr = data["time"]
            flux_arr = data["flux"]
            err_arr = data["flux_err"] if "flux_err" in data.files else None
        return time_arr, flux_arr, err_arr
    if suffix == ".csv":
        df = pd.read_csv(path)
        if "time" not in df.columns or "flux" not in df.columns:
            raise ValueError(f"CSV {path} must contain 'time' and 'flux' columns.")
        err_arr = df["flux_err"].to_numpy() if "flux_err" in df.columns else None
        return df["time"].to_numpy(), df["flux"].to_numpy(), err_arr
    raise ValueError(f"Unsupported light curve format: {suffix}. Use .npz or .csv.")


class ExoplanetPredictor:
    """Load a trained ExoLens checkpoint and score raw or preprocessed light curves."""

    def __init__(self, checkpoint_path: str | Path, device: str = "auto") -> None:
        self.checkpoint_path = Path(checkpoint_path).resolve()
        ckpt = torch.load(self.checkpoint_path, map_location="cpu", weights_only=False)
        self.config: dict[str, Any] = ckpt["config"]
        self.model_name: str = str(ckpt.get("model_name", self.config["model"]["name"]))
        self.task_mode: str = str(self.config.get("data", {}).get("task_mode", "binary"))
        self.device = select_device(device)

        self.model = build_model(self.config, model_name_override=self.model_name).to(self.device)
        self.model.load_state_dict(ckpt["model_state_dict"])
        self.model.eval()

    def predict_lightcurve(
        self,
        time: np.ndarray,
        flux: np.ndarray,
        period: float,
        t0: float,
        duration_hours: float,
        flux_err: np.ndarray | None = None,
        include_gradcam: bool = False,
        include_curve_points: bool = True,
    ) -> dict[str, Any]:
        """Preprocess a light curve and return predictions matching docs/Frontend.md."""
        prep_cfg = self.config["preprocessing"]
        views = create_global_local_views(
            time=time,
            flux=flux,
            flux_err=flux_err,
            period=period,
            t0=t0,
            duration_hours=duration_hours,
            global_bins=int(prep_cfg["global_bins"]),
            local_bins=int(prep_cfg["local_bins"]),
            local_half_width_durations=float(prep_cfg["local_half_width_durations"]),
            sigma_clip_low=(
                float(prep_cfg["sigma_clip_low"])
                if prep_cfg.get("sigma_clip_low") is not None
                else None
            ),
            sigma_clip_high=float(prep_cfg["sigma_clip_high"]),
            detrend_window_length=int(prep_cfg["detrend_window_length"]),
            detrend_polyorder=int(prep_cfg["detrend_polyorder"]),
            use_robust_normalization=bool(prep_cfg.get("use_robust_normalization", True)),
        )

        g_tensor = torch.from_numpy(views["global_view"]).unsqueeze(0).unsqueeze(0).to(self.device)
        l_tensor = torch.from_numpy(views["local_view"]).unsqueeze(0).unsqueeze(0).to(self.device)

        with torch.no_grad():
            logits = self.model(g_tensor, l_tensor)
            if self.task_mode == "binary":
                planet_prob = float(torch.sigmoid(logits.squeeze()).item())
                fp_prob = 1.0 - planet_prob
                eb_prob = round(fp_prob * 60.0, 2)
                other_prob = round(fp_prob * 40.0, 2)
                classification = "Planet candidate" if planet_prob >= 0.5 else "Likely false positive"
                status = "confirmed" if planet_prob >= 0.85 else ("review" if planet_prob >= 0.5 else "warn")
            else:
                probs = torch.softmax(logits[0], dim=-1).cpu().numpy()
                planet_prob = float(probs[0])
                eb_prob = round(float(probs[1]) * 100.0, 2) if len(probs) > 1 else 0.0
                other_prob = round(float(probs[2]) * 100.0, 2) if len(probs) > 2 else 0.0
                top_idx = int(np.argmax(probs))
                classification = ("Planet candidate", "Eclipsing binary", "Non-transit false positive")[top_idx]
                status = "confirmed" if (top_idx == 0 and planet_prob >= 0.85) else ("review" if top_idx == 0 else "warn")

        result: dict[str, Any] = {
            "model": self.model_name,
            "classification": classification,
            "status": status,
            "confidence": round(planet_prob * 100.0, 2),
            "ebProb": eb_prob,
            "otherProb": other_prob,
            "period": float(period),
            "durationHours": float(duration_hours),
        }

        if include_gradcam:
            cams = compute_dual_view_gradcam(self.model.to("cpu"), g_tensor.cpu(), l_tensor.cpu())
            self.model.to(self.device)
            result["gradcam"] = {
                "global": [round(float(v), 4) for v in cams["global_cam"][::10]],
                "local": [round(float(v), 4) for v in cams["local_cam"]],
            }

        if include_curve_points:
            # Downsampled binned curve in ppm matching ExoLens UI contract
            step = max(1, len(views["phase_global"]) // 100)
            dur_phase = (duration_hours / 24.0) / max(period, 1e-6)
            result["bins"] = [
                {
                    "phase": round(float(p), 4),
                    "flux": round(float(f), 2),
                    "inTransit": bool(abs(p) <= dur_phase * 0.5),
                }
                for p, f in zip(views["phase_global"][::step], views["global_flux_ppm"][::step])
            ]

        return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run inference on a light curve file.")
    parser.add_argument("--checkpoint", type=str, required=True, help="Path to trained .pt checkpoint.")
    parser.add_argument("--input", type=str, required=True, help="Path to input .npz or .csv light curve.")
    parser.add_argument("--period", type=float, required=True, help="Orbital period in days.")
    parser.add_argument("--t0", type=float, required=True, help="Transit midpoint epoch (same time frame as input).")
    parser.add_argument("--duration-hours", type=float, required=True, help="Transit duration in hours.")
    parser.add_argument("--gradcam", action="store_true", help="Include 1D Grad-CAM attribution arrays.")
    parser.add_argument("--device", type=str, default="auto", help="Execution device.")
    parser.add_argument("--output", type=str, default=None, help="Optional path to save output JSON.")
    return parser.parse_args()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
    args = parse_args()
    time_arr, flux_arr, err_arr = load_lightcurve_file(Path(args.input).resolve())
    predictor = ExoplanetPredictor(args.checkpoint, device=args.device)
    payload = predictor.predict_lightcurve(
        time=time_arr,
        flux=flux_arr,
        flux_err=err_arr,
        period=args.period,
        t0=args.t0,
        duration_hours=args.duration_hours,
        include_gradcam=args.gradcam,
    )
    text = json.dumps(payload, indent=2)
    if args.output:
        out_path = Path(args.output).resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")
        logger.info("Saved prediction JSON to %s", out_path)
    else:
        print(text)


if __name__ == "__main__":
    main()
