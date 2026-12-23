"""Dual-branch 1D CNN baseline inspired by AstroNet (Shallue & Vanderburg, 2018)."""

from __future__ import annotations

from typing import Any

import torch
import torch.nn as nn


class Conv1DBranch(nn.Module):
    """Stacked Conv1d -> BatchNorm -> GELU -> MaxPool feature extractor."""

    def __init__(
        self,
        in_channels: int,
        channels: list[int],
        kernel_size: int = 5,
        pool_size: int = 4,
    ) -> None:
        super().__init__()
        layers: list[nn.Module] = []
        c_in = in_channels
        padding = kernel_size // 2
        self.last_conv: nn.Conv1d | None = None

        for idx, c_out in enumerate(channels):
            conv1 = nn.Conv1d(c_in, c_out, kernel_size=kernel_size, padding=padding)
            conv2 = nn.Conv1d(c_out, c_out, kernel_size=kernel_size, padding=padding)
            layers.extend(
                [
                    conv1,
                    nn.BatchNorm1d(c_out),
                    nn.GELU(),
                    conv2,
                    nn.BatchNorm1d(c_out),
                    nn.GELU(),
                ]
            )
            self.last_conv = conv2
            # Use gentler pooling on final block for short local sequences
            stride = 2 if idx == len(channels) - 1 else pool_size
            layers.append(nn.MaxPool1d(kernel_size=stride, stride=stride, ceil_mode=True))
            c_in = c_out

        self.net = nn.Sequential(*layers)
        self.out_channels = c_in
        self.gap = nn.AdaptiveAvgPool1d(1)
        self.gmp = nn.AdaptiveMaxPool1d(1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        feat = self.net(x)
        # Concatenate avg + max pooling to capture both baseline stability and sharp transit dips
        pooled_avg = self.gap(feat).squeeze(-1)
        pooled_max = self.gmp(feat).squeeze(-1)
        return torch.cat([pooled_avg, pooled_max], dim=-1)


class ExoplanetCNNBaseline(nn.Module):
    """Dual-view (global + local) 1D CNN classifier for KOI transit vetting."""

    def __init__(
        self,
        in_channels: int = 1,
        num_classes: int = 1,
        global_channels: list[int] | None = None,
        local_channels: list[int] | None = None,
        kernel_size: int = 5,
        fc_dim: int = 256,
        dropout: float = 0.25,
        aux_features: int = 0,
    ) -> None:
        super().__init__()
        global_ch = global_channels or [16, 32, 64, 128]
        local_ch = local_channels or [16, 32, 64]

        self.global_branch = Conv1DBranch(in_channels, global_ch, kernel_size=kernel_size, pool_size=4)
        self.local_branch = Conv1DBranch(in_channels, local_ch, kernel_size=kernel_size, pool_size=2)
        self.aux_features = aux_features

        fused_dim = 2 * self.global_branch.out_channels + 2 * self.local_branch.out_channels + aux_features
        self.head = nn.Sequential(
            nn.Linear(fused_dim, fc_dim),
            nn.LayerNorm(fc_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(fc_dim, fc_dim // 2),
            nn.GELU(),
            nn.Dropout(dropout * 0.5),
            nn.Linear(fc_dim // 2, num_classes),
        )

    def get_gradcam_target_layers(self) -> dict[str, nn.Module]:
        """Return target Conv1d layers for 1D Grad-CAM attribution."""
        assert self.global_branch.last_conv is not None
        assert self.local_branch.last_conv is not None
        return {
            "global": self.global_branch.last_conv,
            "local": self.local_branch.last_conv,
        }

    def forward(
        self,
        global_view: torch.Tensor,
        local_view: torch.Tensor,
        aux_features: torch.Tensor | None = None,
    ) -> torch.Tensor:
        g_feat = self.global_branch(global_view)
        l_feat = self.local_branch(local_view)
        parts = [g_feat, l_feat]
        if self.aux_features > 0:
            if aux_features is None:
                raise ValueError(f"Expected aux_features tensor of width {self.aux_features}.")
            parts.append(aux_features)
        fused = torch.cat(parts, dim=-1)
        return self.head(fused)


def build_cnn_baseline(config: dict[str, Any]) -> ExoplanetCNNBaseline:
    """Instantiate ExoplanetCNNBaseline from YAML config dict."""
    model_cfg = config["model"]
    sub = model_cfg.get("cnn_baseline", {})
    return ExoplanetCNNBaseline(
        in_channels=int(model_cfg.get("in_channels", 1)),
        num_classes=int(model_cfg.get("num_classes", 1)),
        global_channels=list(sub.get("global_channels", [16, 32, 64, 128])),
        local_channels=list(sub.get("local_channels", [16, 32, 64])),
        kernel_size=int(sub.get("kernel_size", 5)),
        fc_dim=int(sub.get("fc_dim", 256)),
        dropout=float(model_cfg.get("dropout", 0.25)),
        aux_features=int(model_cfg.get("aux_features", 0)),
    )
