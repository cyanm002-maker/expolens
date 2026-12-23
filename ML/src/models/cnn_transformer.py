"""Hybrid dual-branch 1D CNN + Transformer encoder for exoplanet transit vetting."""

from __future__ import annotations

from typing import Any

import torch
import torch.nn as nn


class ConvStem1D(nn.Module):
    """Convolutional stem that extracts local morphological features before attention."""

    def __init__(
        self,
        in_channels: int,
        channels: list[int],
        kernel_size: int = 5,
        pool_tokens: int = 64,
    ) -> None:
        super().__init__()
        layers: list[nn.Module] = []
        c_in = in_channels
        padding = kernel_size // 2
        self.last_conv: nn.Conv1d | None = None

        for c_out in channels:
            conv = nn.Conv1d(c_in, c_out, kernel_size=kernel_size, padding=padding)
            layers.extend(
                [
                    conv,
                    nn.BatchNorm1d(c_out),
                    nn.GELU(),
                    nn.MaxPool1d(kernel_size=2, stride=2, ceil_mode=True),
                ]
            )
            self.last_conv = conv
            c_in = c_out

        self.conv_net = nn.Sequential(*layers)
        self.pool = nn.AdaptiveAvgPool1d(pool_tokens)
        self.out_channels = c_in

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        feat = self.conv_net(x)           # (B, C, L')
        pooled = self.pool(feat)          # (B, C, T)
        return pooled.transpose(1, 2)     # (B, T, C)


class ExoplanetCNNTransformer(nn.Module):
    """Dual-view 1D CNN stem followed by a shared Transformer encoder.

    Self-attention models long-range phase correlations across the full orbit
    (e.g., comparing the primary transit at phase 0 against a potential secondary
    eclipse near phase +/- 0.5) while integrating zoomed ingress/egress shape.
    """

    def __init__(
        self,
        in_channels: int = 1,
        num_classes: int = 1,
        global_channels: list[int] | None = None,
        local_channels: list[int] | None = None,
        kernel_size: int = 5,
        d_model: int = 128,
        nhead: int = 4,
        num_layers: int = 2,
        dim_feedforward: int = 256,
        global_pool_tokens: int = 64,
        local_pool_tokens: int = 32,
        fc_dim: int = 256,
        dropout: float = 0.25,
        aux_features: int = 0,
    ) -> None:
        super().__init__()
        global_ch = global_channels or [16, 32, 64]
        local_ch = local_channels or [16, 32, 64]

        self.global_stem = ConvStem1D(in_channels, global_ch, kernel_size=kernel_size, pool_tokens=global_pool_tokens)
        self.local_stem = ConvStem1D(in_channels, local_ch, kernel_size=kernel_size, pool_tokens=local_pool_tokens)

        self.global_proj = nn.Linear(self.global_stem.out_channels, d_model)
        self.local_proj = nn.Linear(self.local_stem.out_channels, d_model)

        self.cls_token = nn.Parameter(torch.zeros(1, 1, d_model))
        self.global_pos = nn.Parameter(torch.randn(1, global_pool_tokens, d_model) * 0.02)
        self.local_pos = nn.Parameter(torch.randn(1, local_pool_tokens, d_model) * 0.02)
        self.branch_embed = nn.Embedding(2, d_model)  # 0 = global orbit, 1 = local transit

        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=nhead,
            dim_feedforward=dim_feedforward,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.transformer = nn.TransformerEncoder(
            encoder_layer,
            num_layers=num_layers,
            enable_nested_tensor=False,
        )
        self.norm = nn.LayerNorm(d_model)
        self.aux_features = aux_features

        fused_dim = d_model * 3 + aux_features  # [CLS] + mean(global tokens) + mean(local tokens)
        self.head = nn.Sequential(
            nn.Linear(fused_dim, fc_dim),
            nn.LayerNorm(fc_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(fc_dim, num_classes),
        )
        self.global_pool_tokens = global_pool_tokens
        self.local_pool_tokens = local_pool_tokens

    def get_gradcam_target_layers(self) -> dict[str, nn.Module]:
        """Return target Conv1d layers for 1D Grad-CAM attribution."""
        assert self.global_stem.last_conv is not None
        assert self.local_stem.last_conv is not None
        return {
            "global": self.global_stem.last_conv,
            "local": self.local_stem.last_conv,
        }

    def forward(
        self,
        global_view: torch.Tensor,
        local_view: torch.Tensor,
        aux_features: torch.Tensor | None = None,
    ) -> torch.Tensor:
        batch_size = global_view.size(0)
        device = global_view.device

        g_tokens = self.global_proj(self.global_stem(global_view)) + self.global_pos
        l_tokens = self.local_proj(self.local_stem(local_view)) + self.local_pos

        g_type = self.branch_embed(torch.zeros(1, self.global_pool_tokens, dtype=torch.long, device=device))
        l_type = self.branch_embed(torch.ones(1, self.local_pool_tokens, dtype=torch.long, device=device))
        g_tokens = g_tokens + g_type
        l_tokens = l_tokens + l_type

        cls = self.cls_token.expand(batch_size, -1, -1)
        seq = torch.cat([cls, g_tokens, l_tokens], dim=1)
        encoded = self.norm(self.transformer(seq))

        cls_out = encoded[:, 0, :]
        g_out = encoded[:, 1 : 1 + self.global_pool_tokens, :].mean(dim=1)
        l_out = encoded[:, 1 + self.global_pool_tokens :, :].mean(dim=1)

        parts = [cls_out, g_out, l_out]
        if self.aux_features > 0:
            if aux_features is None:
                raise ValueError(f"Expected aux_features tensor of width {self.aux_features}.")
            parts.append(aux_features)
        return self.head(torch.cat(parts, dim=-1))


def build_cnn_transformer(config: dict[str, Any]) -> ExoplanetCNNTransformer:
    """Instantiate ExoplanetCNNTransformer from YAML config dict."""
    model_cfg = config["model"]
    sub = model_cfg.get("cnn_transformer", {})
    return ExoplanetCNNTransformer(
        in_channels=int(model_cfg.get("in_channels", 1)),
        num_classes=int(model_cfg.get("num_classes", 1)),
        global_channels=list(sub.get("global_channels", [16, 32, 64])),
        local_channels=list(sub.get("local_channels", [16, 32, 64])),
        kernel_size=int(sub.get("kernel_size", 5)),
        d_model=int(sub.get("d_model", 128)),
        nhead=int(sub.get("nhead", 4)),
        num_layers=int(sub.get("num_layers", 2)),
        dim_feedforward=int(sub.get("dim_feedforward", 256)),
        global_pool_tokens=int(sub.get("global_pool_tokens", 64)),
        local_pool_tokens=int(sub.get("local_pool_tokens", 32)),
        fc_dim=int(sub.get("fc_dim", 256)),
        dropout=float(model_cfg.get("dropout", 0.25)),
        aux_features=int(model_cfg.get("aux_features", 0)),
    )


def build_model(config: dict[str, Any], model_name_override: str | None = None) -> nn.Module:
    """Factory returning the configured model architecture."""
    from src.models.cnn_baseline import build_cnn_baseline

    name = str(model_name_override or config["model"]["name"]).lower().strip()
    if name == "cnn_baseline":
        return build_cnn_baseline(config)
    if name == "cnn_transformer":
        return build_cnn_transformer(config)
    raise ValueError(f"Unknown model name {name!r}. Choose 'cnn_baseline' or 'cnn_transformer'.")
