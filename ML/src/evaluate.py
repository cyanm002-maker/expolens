"""Evaluation, calibration diagnostics, and Grad-CAM plotting for ExoLens models."""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

import numpy as np
import torch
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)

from src.data.dataset import build_dataloaders
from src.data.download_data import load_config, resolve_path
from src.models.cnn_transformer import build_model
from src.models.gradcam import compute_dual_view_gradcam, plot_gradcam_overlay
from src.train import compute_metrics, select_device

logger = logging.getLogger(__name__)


def expected_calibration_error(y_true: np.ndarray, probs: np.ndarray, n_bins: int = 10) -> float:
    """Compute Expected Calibration Error (ECE) for binary probabilities."""
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    if n == 0:
        return float("nan")
    for lo, hi in zip(bins[:-1], bins[1:]):
        mask = (probs >= lo) & (probs < hi if hi < 1.0 else probs <= hi)
        if np.any(mask):
            acc = float(np.mean(y_true[mask]))
            conf = float(np.mean(probs[mask]))
            ece += (np.sum(mask) / n) * abs(acc - conf)
    return float(ece)


def save_binary_diagnostic_plots(
    y_true: np.ndarray,
    probs: np.ndarray,
    threshold: float,
    plots_dir: Path,
    tag: str,
    n_cal_bins: int = 10,
) -> None:
    """Save ROC, PR, Confusion Matrix, and Calibration plots."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plots_dir.mkdir(parents=True, exist_ok=True)
    y_pred = (probs >= threshold).astype(int)
    has_both = len(np.unique(y_true)) >= 2

    fig, axes = plt.subplots(2, 2, figsize=(11, 9), constrained_layout=True)

    # 1. ROC curve
    if has_both:
        fpr, tpr, _ = roc_curve(y_true, probs)
        auc = roc_auc_score(y_true, probs)
        axes[0, 0].plot(fpr, tpr, linewidth=2, label=f"ROC-AUC = {auc:.3f}")
    axes[0, 0].plot([0, 1], [0, 1], linestyle="--", color="gray")
    axes[0, 0].set_title("ROC Curve")
    axes[0, 0].set_xlabel("False Positive Rate")
    axes[0, 0].set_ylabel("True Positive Rate")
    axes[0, 0].legend()
    axes[0, 0].grid(alpha=0.25)

    # 2. Precision-Recall curve
    if has_both:
        prec, rec, _ = precision_recall_curve(y_true, probs)
        ap = average_precision_score(y_true, probs)
        axes[0, 1].plot(rec, prec, linewidth=2, color="#0f766e", label=f"PR-AUC = {ap:.3f}")
        axes[0, 1].legend()
    axes[0, 1].set_title("Precision-Recall Curve")
    axes[0, 1].set_xlabel("Recall")
    axes[0, 1].set_ylabel("Precision")
    axes[0, 1].grid(alpha=0.25)

    # 3. Confusion Matrix
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    im = axes[1, 0].imshow(cm, cmap="Blues")
    for r in range(2):
        for c in range(2):
            axes[1, 0].text(c, r, str(cm[r, c]), ha="center", va="center", fontsize=12, fontweight="bold")
    axes[1, 0].set_xticks([0, 1], ["False Pos", "Planet"])
    axes[1, 0].set_yticks([0, 1], ["False Pos", "Planet"])
    axes[1, 0].set_title(f"Confusion Matrix (thr={threshold:.2f})")
    axes[1, 0].set_xlabel("Predicted")
    axes[1, 0].set_ylabel("Actual")
    fig.colorbar(im, ax=axes[1, 0])

    # 4. Calibration diagram
    bins = np.linspace(0.0, 1.0, n_cal_bins + 1)
    bin_confs, bin_accs = [], []
    for lo, hi in zip(bins[:-1], bins[1:]):
        mask = (probs >= lo) & (probs < hi if hi < 1.0 else probs <= hi)
        if np.any(mask):
            bin_confs.append(float(np.mean(probs[mask])))
            bin_accs.append(float(np.mean(y_true[mask])))
    axes[1, 1].plot([0, 1], [0, 1], linestyle="--", color="gray", label="Perfect calibration")
    if bin_confs:
        axes[1, 1].plot(bin_confs, bin_accs, marker="o", linewidth=2, color="#b45309", label="Model")
    axes[1, 1].set_title("Reliability Diagram")
    axes[1, 1].set_xlabel("Mean Predicted Probability")
    axes[1, 1].set_ylabel("Observed Positive Fraction")
    axes[1, 1].legend()
    axes[1, 1].grid(alpha=0.25)

    fig.suptitle(f"Evaluation Diagnostics — {tag}", fontsize=13, fontweight="bold")
    fig.savefig(plots_dir / f"diagnostics_{tag}.png", dpi=150)
    plt.close(fig)


def evaluate(
    config: dict[str, Any],
    checkpoint_path: Path,
    ml_root: Path,
    split: str = "test",
) -> dict[str, Any]:
    """Evaluate a trained checkpoint and save metrics JSON + plots + Grad-CAM overlays."""
    ckpt = torch.load(checkpoint_path, map_location="cpu", weights_only=False)
    ckpt_config = ckpt.get("config", config)
    model_name = str(ckpt.get("model_name", ckpt_config["model"]["name"]))

    device = select_device(str(config["training"].get("device", "auto")))
    model = build_model(ckpt_config, model_name_override=model_name).to(device)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    train_loader, val_loader, test_loader, data_info = build_dataloaders(config, ml_root=ml_root)
    loader_map = {"train": train_loader, "val": val_loader, "test": test_loader}
    loader = loader_map[split]
    task_mode = data_info["task_mode"]
    eval_cfg = config.get("evaluation", {})
    threshold = float(eval_cfg.get("threshold", 0.5))

    y_true_list: list[np.ndarray] = []
    probs_list: list[np.ndarray] = []
    sample_items: list[dict[str, Any]] = []

    with torch.no_grad():
        for batch in loader:
            g = batch["global_view"].to(device)
            l = batch["local_view"].to(device)
            logits = model(g, l)
            if task_mode == "binary":
                probs = torch.sigmoid(logits.squeeze(-1))
            else:
                probs = torch.softmax(logits, dim=-1)

            y_true_list.append(batch["label"].numpy())
            probs_list.append(probs.cpu().numpy())

            if len(sample_items) < int(eval_cfg.get("gradcam_num_samples", 4)):
                for i in range(min(g.size(0), int(eval_cfg.get("gradcam_num_samples", 4)) - len(sample_items))):
                    sample_items.append(
                        {
                            "global_view": g[i : i + 1].cpu(),
                            "local_view": l[i : i + 1].cpu(),
                            "label": float(batch["label"][i].item()),
                            "prob": probs[i].cpu().numpy().tolist(),
                            "name": str(batch["kepoi_name"][i]) if "kepoi_name" in batch else f"sample_{len(sample_items)}",
                        }
                    )

    y_true = np.concatenate(y_true_list, axis=0)
    probs_arr = np.concatenate(probs_list, axis=0)
    metrics = compute_metrics(y_true, probs_arr, task_mode=task_mode, threshold=threshold)

    if task_mode == "binary":
        metrics["brier_score"] = float(brier_score_loss(y_true.astype(int), probs_arr))
        metrics["ece"] = expected_calibration_error(
            y_true.astype(int), probs_arr, n_bins=int(eval_cfg.get("num_calibration_bins", 10))
        )
        metrics["confusion_matrix"] = confusion_matrix(
            y_true.astype(int), (probs_arr >= threshold).astype(int), labels=[0, 1]
        ).tolist()

    plots_dir = resolve_path(ml_root, config["paths"]["plots_dir"])
    checkpoints_dir = resolve_path(ml_root, config["paths"]["checkpoints_dir"])
    tag = f"{model_name}_{split}"

    if task_mode == "binary":
        save_binary_diagnostic_plots(
            y_true.astype(int),
            probs_arr,
            threshold=threshold,
            plots_dir=plots_dir,
            tag=tag,
            n_cal_bins=int(eval_cfg.get("num_calibration_bins", 10)),
        )

    # Generate 1D Grad-CAM explanation overlays on sample predictions
    model_cpu = model.to("cpu")
    for idx, sample in enumerate(sample_items):
        cams = compute_dual_view_gradcam(model_cpu, sample["global_view"], sample["local_view"])
        prob_str = f"{sample['prob']:.3f}" if isinstance(sample["prob"], (float, int)) else str(sample["prob"])
        title = f"{model_name} | {sample['name']} | true={int(sample['label'])} | pred={prob_str}"
        plot_gradcam_overlay(
            global_flux=sample["global_view"].squeeze().numpy(),
            local_flux=sample["local_view"].squeeze().numpy(),
            global_cam=cams["global_cam"],
            local_cam=cams["local_cam"],
            title=title,
            save_path=plots_dir / f"gradcam_{tag}_{idx}_{sample['name']}.png",
        )

    out_path = checkpoints_dir / f"metrics_{tag}.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    result = {"model_name": model_name, "split": split, "checkpoint": str(checkpoint_path), "metrics": metrics}
    out_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    logger.info("Evaluation complete (%s): %s", tag, metrics)
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Evaluate a trained ExoLens model checkpoint.")
    parser.add_argument("--config", type=str, default="configs/config.yaml", help="Path to YAML config.")
    parser.add_argument("--checkpoint", type=str, required=True, help="Path to .pt model checkpoint.")
    parser.add_argument("--split", type=str, default="test", choices=["train", "val", "test"])
    return parser.parse_args()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
    args = parse_args()
    config_path = Path(args.config).resolve()
    config = load_config(config_path)
    evaluate(config, checkpoint_path=Path(args.checkpoint).resolve(), ml_root=config_path.parent.parent, split=args.split)


if __name__ == "__main__":
    main()
