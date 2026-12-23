"""1D Grad-CAM explainability utilities for phase-folded light curve models."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F


class GradCAM1D:
    """Compute 1D Grad-CAM importance maps for dual-branch Conv1d models."""

    def __init__(self, model: nn.Module, target_layer: nn.Module) -> None:
        self.model = model
        self.target_layer = target_layer
        self._activations: torch.Tensor | None = None
        self._gradients: torch.Tensor | None = None
        self._fwd_handle = target_layer.register_forward_hook(self._save_activation)
        self._bwd_handle = target_layer.register_full_backward_hook(self._save_gradient)

    def _save_activation(self, _module: nn.Module, _inp: tuple[Any, ...], out: torch.Tensor) -> None:
        self._activations = out.detach()

    def _save_gradient(
        self,
        _module: nn.Module,
        _grad_in: tuple[torch.Tensor | None, ...],
        grad_out: tuple[torch.Tensor | None, ...],
    ) -> None:
        if grad_out and grad_out[0] is not None:
            self._gradients = grad_out[0].detach()

    def remove(self) -> None:
        """Detach PyTorch hooks to release references and memory."""
        self._fwd_handle.remove()
        self._bwd_handle.remove()

    def __enter__(self) -> "GradCAM1D":
        return self

    def __exit__(self, *_exc: object) -> None:
        self.remove()

    def generate(
        self,
        global_view: torch.Tensor,
        local_view: torch.Tensor,
        target_length: int,
        target_class: int | None = None,
    ) -> np.ndarray:
        """Compute normalized [0, 1] Grad-CAM curve upsampled to target_length.

        Parameters
        ----------
        global_view:
            Tensor of shape (1, 1, global_bins).
        local_view:
            Tensor of shape (1, 1, local_bins).
        target_length:
            Length of the view to interpolate the CAM heatmap onto.
        target_class:
            Class index for multiclass models (defaults to argmax). Ignored for binary output.
        """
        was_training = self.model.training
        self.model.eval()
        self.model.zero_grad(set_to_none=True)

        logits = self.model(global_view, local_view)
        if logits.shape[-1] == 1:
            score = logits[0, 0]
        else:
            cls_idx = int(torch.argmax(logits[0]).item()) if target_class is None else int(target_class)
            score = logits[0, cls_idx]

        score.backward()

        if self._activations is None or self._gradients is None:
            raise RuntimeError("Grad-CAM hooks did not capture activations/gradients for the target layer.")

        # Channel weights: global average pooling of gradients over time/phase axis
        weights = self._gradients.mean(dim=-1, keepdim=True)  # (1, C, 1)
        cam = (weights * self._activations).sum(dim=1, keepdim=True)  # (1, 1, L')
        cam = F.relu(cam)
        cam = F.interpolate(cam, size=target_length, mode="linear", align_corners=False)
        cam_np = cam.squeeze().cpu().numpy().astype(np.float32)

        max_val = float(np.max(cam_np))
        if max_val > 1e-8:
            cam_np = cam_np / max_val
        else:
            cam_np = np.zeros_like(cam_np)

        if was_training:
            self.model.train()
        return cam_np


def compute_dual_view_gradcam(
    model: nn.Module,
    global_view: torch.Tensor,
    local_view: torch.Tensor,
    target_class: int | None = None,
) -> dict[str, np.ndarray]:
    """Compute Grad-CAM heatmaps for both global and local branches."""
    if not hasattr(model, "get_gradcam_target_layers"):
        raise TypeError(f"{type(model).__name__} must implement get_gradcam_target_layers().")

    layers = model.get_gradcam_target_layers()
    g_in = global_view[:1].detach().clone().requires_grad_(True)
    l_in = local_view[:1].detach().clone().requires_grad_(True)

    with GradCAM1D(model, layers["global"]) as g_cam:
        cam_global = g_cam.generate(g_in, l_in, target_length=g_in.shape[-1], target_class=target_class)
    with GradCAM1D(model, layers["local"]) as l_cam:
        cam_local = l_cam.generate(g_in, l_in, target_length=l_in.shape[-1], target_class=target_class)

    return {"global_cam": cam_global, "local_cam": cam_local}


def plot_gradcam_overlay(
    global_flux: np.ndarray,
    local_flux: np.ndarray,
    global_cam: np.ndarray,
    local_cam: np.ndarray,
    title: str,
    save_path: Path,
) -> Path:
    """Save a two-panel figure overlaying 1D Grad-CAM importance on phase-folded views."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    save_path.parent.mkdir(parents=True, exist_ok=True)
    phase_global = np.linspace(-0.5, 0.5, len(global_flux))
    phase_local = np.linspace(-1.0, 1.0, len(local_flux))

    fig, axes = plt.subplots(1, 2, figsize=(13, 4.2), constrained_layout=True)

    for ax, x, y, cam, xlabel, subtitle in (
        (axes[0], phase_global, global_flux, global_cam, "Orbital Phase", "Global View (Full Orbit)"),
        (axes[1], phase_local, local_flux, local_cam, "Relative Transit Window", "Local View (Transit Zoom)"),
    ):
        ax.plot(x, y, color="#1f2937", linewidth=0.9, alpha=0.85, label="Normalized flux")
        scatter = ax.scatter(x, y, c=cam, cmap="inferno", s=10, vmin=0.0, vmax=1.0, zorder=3, label="Grad-CAM")
        ax.set_title(subtitle)
        ax.set_xlabel(xlabel)
        ax.set_ylabel("Relative Normalized Flux")
        ax.grid(alpha=0.25)
        ax.axvline(0.0, color="#3b82f6", linestyle="--", linewidth=0.8, alpha=0.6)
        fig.colorbar(scatter, ax=ax, label="Importance")

    fig.suptitle(title, fontsize=12, fontweight="bold")
    fig.savefig(save_path, dpi=150)
    plt.close(fig)
    return save_path
