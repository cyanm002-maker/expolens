"""Training entry point for ExoLens exoplanet transit classifiers."""

from __future__ import annotations

import argparse
import json
import logging
import random
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score, roc_auc_score
from torch.utils.data import DataLoader

from src.data.dataset import build_dataloaders
from src.data.download_data import load_config, resolve_path
from src.models.cnn_transformer import build_model

logger = logging.getLogger(__name__)


def set_seed(seed: int) -> None:
    """Fix random seeds across Python, NumPy, and PyTorch."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def select_device(device_pref: str = "auto") -> torch.device:
    """Pick execution device from preference string."""
    pref = device_pref.lower().strip()
    if pref == "auto":
        if torch.cuda.is_available():
            return torch.device("cuda")
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return torch.device("mps")
        return torch.device("cpu")
    return torch.device(pref)


def compute_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    task_mode: str = "binary",
    threshold: float = 0.5,
) -> dict[str, float]:
    """Compute classification metrics safely even on small or single-class splits."""
    if task_mode == "binary":
        y_t = y_true.astype(int)
        y_p = (probs >= threshold).astype(int)
        has_both = len(np.unique(y_t)) >= 2
        return {
            "accuracy": float(np.mean(y_t == y_p)),
            "precision": float(precision_score(y_t, y_p, zero_division=0)),
            "recall": float(recall_score(y_t, y_p, zero_division=0)),
            "f1": float(f1_score(y_t, y_p, zero_division=0)),
            "roc_auc": float(roc_auc_score(y_t, probs)) if has_both else float("nan"),
            "pr_auc": float(average_precision_score(y_t, probs)) if has_both else float("nan"),
        }

    y_t = y_true.astype(int)
    y_p = np.argmax(probs, axis=1)
    has_multi = len(np.unique(y_t)) >= 2
    return {
        "accuracy": float(np.mean(y_t == y_p)),
        "precision": float(precision_score(y_t, y_p, average="macro", zero_division=0)),
        "recall": float(recall_score(y_t, y_p, average="macro", zero_division=0)),
        "f1": float(f1_score(y_t, y_p, average="macro", zero_division=0)),
        "roc_auc": (
            float(roc_auc_score(y_t, probs, multi_class="ovr", average="macro")) if has_multi else float("nan")
        ),
        "pr_auc": float("nan"),
    }


def run_epoch(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    device: torch.device,
    task_mode: str,
    optimizer: torch.optim.Optimizer | None = None,
    grad_clip_norm: float = 1.0,
    use_amp: bool = False,
    threshold: float = 0.5,
) -> tuple[float, dict[str, float]]:
    """Run one training or evaluation epoch."""
    is_train = optimizer is not None
    model.train(is_train)

    total_loss = 0.0
    n_samples = 0
    all_targets: list[np.ndarray] = []
    all_probs: list[np.ndarray] = []

    amp_enabled = use_amp and device.type == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=amp_enabled) if is_train else None

    for batch in loader:
        global_v = batch["global_view"].to(device)
        local_v = batch["local_view"].to(device)
        targets = batch["label"].to(device)

        if is_train:
            optimizer.zero_grad(set_to_none=True)

        with torch.set_grad_enabled(is_train):
            with torch.amp.autocast(device_type=device.type, enabled=amp_enabled):
                logits = model(global_v, local_v)
                if task_mode == "binary":
                    loss = criterion(logits.squeeze(-1), targets)
                    probs = torch.sigmoid(logits.squeeze(-1))
                else:
                    loss = criterion(logits, targets)
                    probs = torch.softmax(logits, dim=-1)

            if is_train:
                assert scaler is not None and optimizer is not None
                scaler.scale(loss).backward()
                scaler.unscale_(optimizer)
                if grad_clip_norm > 0:
                    nn.utils.clip_grad_norm_(model.parameters(), grad_clip_norm)
                scaler.step(optimizer)
                scaler.update()

        bs = global_v.size(0)
        total_loss += float(loss.item()) * bs
        n_samples += bs
        all_targets.append(targets.detach().cpu().numpy())
        all_probs.append(probs.detach().cpu().numpy())

    avg_loss = total_loss / max(n_samples, 1)
    y_true = np.concatenate(all_targets, axis=0) if all_targets else np.zeros(0)
    y_prob = np.concatenate(all_probs, axis=0) if all_probs else np.zeros(0)
    metrics = compute_metrics(y_true, y_prob, task_mode=task_mode, threshold=threshold) if n_samples > 0 else {}
    return avg_loss, metrics


def save_training_curves(history: list[dict[str, Any]], save_path: Path, model_name: str) -> None:
    """Plot and save train/val loss and validation ranking metrics."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    save_path.parent.mkdir(parents=True, exist_ok=True)
    epochs = [h["epoch"] for h in history]

    fig, axes = plt.subplots(1, 2, figsize=(11, 4.2), constrained_layout=True)

    axes[0].plot(epochs, [h["train_loss"] for h in history], label="Train loss", linewidth=1.8)
    axes[0].plot(epochs, [h["val_loss"] for h in history], label="Val loss", linewidth=1.8)
    axes[0].set_title("Loss")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Loss")
    axes[0].legend()
    axes[0].grid(alpha=0.25)

    axes[1].plot(epochs, [h["val_f1"] for h in history], label="Val F1", linewidth=1.8)
    if any(np.isfinite(h.get("val_pr_auc", float("nan"))) for h in history):
        axes[1].plot(epochs, [h["val_pr_auc"] for h in history], label="Val PR-AUC", linewidth=1.8)
    if any(np.isfinite(h.get("val_roc_auc", float("nan"))) for h in history):
        axes[1].plot(epochs, [h["val_roc_auc"] for h in history], label="Val ROC-AUC", linewidth=1.8)
    axes[1].set_title("Validation Metrics")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("Score")
    axes[1].set_ylim(0.0, 1.05)
    axes[1].legend()
    axes[1].grid(alpha=0.25)

    fig.suptitle(f"Training Curves — {model_name}", fontsize=12, fontweight="bold")
    fig.savefig(save_path, dpi=150)
    plt.close(fig)


def train(config: dict[str, Any], ml_root: Path, model_name_override: str | None = None) -> Path:
    """Train the configured model and save best checkpoint + training plots."""
    seed = int(config["project"].get("seed", 42))
    set_seed(seed)

    train_cfg = config["training"]
    eval_cfg = config.get("evaluation", {})
    paths_cfg = config["paths"]
    model_name = str(model_name_override or config["model"]["name"]).lower().strip()
    config["model"]["name"] = model_name

    device = select_device(str(train_cfg.get("device", "auto")))
    logger.info("Training model=%s on device=%s", model_name, device)

    train_loader, val_loader, _test_loader, data_info = build_dataloaders(config, ml_root=ml_root)
    task_mode = data_info["task_mode"]
    logger.info("Dataset sizes: %s | task_mode=%s", data_info["sizes"], task_mode)

    model = build_model(config, model_name_override=model_name).to(device)
    n_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    logger.info("Trainable parameters: %d", n_params)

    class_weight = data_info["class_weight"]
    if task_mode == "binary":
        pos_weight = class_weight.to(device) if class_weight is not None else None
        criterion: nn.Module = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    else:
        weight = class_weight.to(device) if class_weight is not None else None
        criterion = nn.CrossEntropyLoss(weight=weight)

    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(train_cfg.get("learning_rate", 5e-4)),
        weight_decay=float(train_cfg.get("weight_decay", 1e-4)),
    )
    epochs = int(train_cfg.get("epochs", 25))
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(epochs, 1))
    patience = int(train_cfg.get("early_stopping_patience", 7))
    grad_clip = float(train_cfg.get("grad_clip_norm", 1.0))
    use_amp = bool(train_cfg.get("use_amp", False))
    threshold = float(eval_cfg.get("threshold", 0.5))

    checkpoints_dir = resolve_path(ml_root, paths_cfg["checkpoints_dir"])
    plots_dir = resolve_path(ml_root, paths_cfg["plots_dir"])
    checkpoints_dir.mkdir(parents=True, exist_ok=True)
    plots_dir.mkdir(parents=True, exist_ok=True)
    best_ckpt_path = checkpoints_dir / f"{model_name}_best.pt"

    history: list[dict[str, Any]] = []
    best_score = -float("inf")
    epochs_no_improve = 0

    for epoch in range(1, epochs + 1):
        train_loss, train_metrics = run_epoch(
            model, train_loader, criterion, device, task_mode,
            optimizer=optimizer, grad_clip_norm=grad_clip, use_amp=use_amp, threshold=threshold,
        )
        val_loss, val_metrics = run_epoch(
            model, val_loader, criterion, device, task_mode,
            optimizer=None, threshold=threshold,
        )
        scheduler.step()

        # Primary selection score: PR-AUC (binary) or F1 (multiclass), fallback to -val_loss
        candidate = val_metrics.get("pr_auc", float("nan")) if task_mode == "binary" else val_metrics.get("f1", float("nan"))
        monitor_score = float(candidate) if np.isfinite(candidate) else -val_loss

        row = {
            "epoch": epoch,
            "lr": float(optimizer.param_groups[0]["lr"]),
            "train_loss": train_loss,
            "val_loss": val_loss,
            "train_f1": train_metrics.get("f1", float("nan")),
            "val_f1": val_metrics.get("f1", float("nan")),
            "val_roc_auc": val_metrics.get("roc_auc", float("nan")),
            "val_pr_auc": val_metrics.get("pr_auc", float("nan")),
        }
        history.append(row)

        logger.info(
            "Epoch %02d/%02d | train_loss=%.4f | val_loss=%.4f | val_f1=%.4f | val_pr_auc=%.4f | val_roc_auc=%.4f",
            epoch, epochs, train_loss, val_loss,
            row["val_f1"], row["val_pr_auc"], row["val_roc_auc"],
        )

        if monitor_score > best_score:
            best_score = monitor_score
            epochs_no_improve = 0
            torch.save(
                {
                    "model_name": model_name,
                    "model_state_dict": model.state_dict(),
                    "config": config,
                    "epoch": epoch,
                    "val_metrics": val_metrics,
                    "val_loss": val_loss,
                },
                best_ckpt_path,
            )
            logger.info("Saved new best checkpoint to %s (score=%.4f)", best_ckpt_path, best_score)
        else:
            epochs_no_improve += 1
            if epochs_no_improve >= patience:
                logger.info("Early stopping triggered after %d epochs without improvement.", patience)
                break

    history_path = checkpoints_dir / f"history_{model_name}.json"
    history_path.write_text(json.dumps(history, indent=2), encoding="utf-8")
    save_training_curves(history, plots_dir / f"training_curves_{model_name}.png", model_name=model_name)
    logger.info("Training complete. Best checkpoint: %s", best_ckpt_path)
    return best_ckpt_path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train ExoLens light-curve classifier.")
    parser.add_argument("--config", type=str, default="configs/config.yaml", help="Path to YAML config.")
    parser.add_argument("--model", type=str, default=None, choices=["cnn_baseline", "cnn_transformer"])
    parser.add_argument("--epochs", type=int, default=None, help="Override epoch count.")
    parser.add_argument("--batch-size", type=int, default=None, help="Override batch size.")
    parser.add_argument("--lr", type=float, default=None, help="Override learning rate.")
    parser.add_argument("--device", type=str, default=None, help="Override device (auto/cpu/cuda/mps).")
    return parser.parse_args()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
    args = parse_args()
    config_path = Path(args.config).resolve()
    config = load_config(config_path)

    if args.epochs is not None:
        config["training"]["epochs"] = args.epochs
    if args.batch_size is not None:
        config["training"]["batch_size"] = args.batch_size
    if args.lr is not None:
        config["training"]["learning_rate"] = args.lr
    if args.device is not None:
        config["training"]["device"] = args.device

    train(config, ml_root=config_path.parent.parent, model_name_override=args.model)


if __name__ == "__main__":
    main()
