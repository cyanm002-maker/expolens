import asyncio
import sys
from pathlib import Path

import numpy as np
import pytest
import torch

from app.db import LocalStore
from app.schemas.target import TransitGeometry, VettingCheck
from app.services.bls_service import BLSResult
from app.services.mast_fetcher import TargetFetchError, fetch_light_curve
from app.services.ml_adapter import MLClassifierAdapter
from app.services.target_resolver import resolve_target
from scripts.seed_demo_stars import seed_demo_dataset


def _sample_bls_and_vetting(warn: bool = False):
    bls = BLSResult(
        period=3.5,
        period_err=0.0001,
        t0=1.2,
        duration_hours=2.4,
        depth_ppm=180.0,
        depth_err=12.0,
        snr=18.4,
        periodogram=[],
    )
    checks = [
        VettingCheck(
            name="Odd / even transit depth",
            detail="Mismatch" if warn else "Consistent",
            status="fail" if warn else "pass",
            label="FAIL" if warn else "PASS",
        ),
        VettingCheck(
            name="Secondary eclipse test",
            detail="Secondary dip" if warn else "No occultation",
            status="fail" if warn else "pass",
            label="FAIL" if warn else "PASS",
        ),
        VettingCheck(
            name="Transit morphology (U vs V)",
            detail="V-profile" if warn else "Flat-bottomed U-profile",
            status="fail" if warn else "pass",
            label="FAIL" if warn else "PASS",
        ),
        VettingCheck(name="Pixel centroid shift", detail="Stable", status="pass", label="PASS"),
        VettingCheck(name="Epoch & period stability", detail="Coherent", status="pass", label="PASS"),
        VettingCheck(name="Detection SNR threshold", detail="SNR 18.4", status="pass", label="PASS"),
    ]
    geom = TransitGeometry(
        impactParameter=0.88 if warn else 0.22,
        aOverRstar=5.2 if warn else 12.1,
        morphology="Grazing V-profile" if warn else "Flat-bottomed U-profile",
        oddDepthPpm=210.0 if warn else 179.0,
        evenDepthPpm=150.0 if warn else 181.0,
        oddEvenSigma=3.4 if warn else 0.3,
    )
    return bls, checks, geom


def test_ml_adapter_fallback_without_checkpoint():
    adapter = MLClassifierAdapter(checkpoint_path=None, config_path=None)
    assert adapter.is_model_loaded is False

    g_view = np.zeros(2001, dtype=np.float32)
    l_view = np.zeros(201, dtype=np.float32)
    bls, checks, geom = _sample_bls_and_vetting(warn=False)

    res = adapter.score(g_view, l_view, bls, checks, geom)
    assert res.model_source == "heuristic_fallback"
    assert res.classification in {"Planet candidate", "Eclipsing binary", "Likely false positive"}
    assert "CONFIRMED" not in res.status_label.upper()

    bls_eb, checks_eb, geom_eb = _sample_bls_and_vetting(warn=True)
    res_eb = adapter.score(g_view, l_view, bls_eb, checks_eb, geom_eb)
    assert res_eb.status == "warn"
    assert res_eb.classification in {"Eclipsing binary", "Likely false positive"}
    assert "CONFIRMED" not in res_eb.status_label.upper()


def test_ml_adapter_loads_pytorch_checkpoint(tmp_path):
    ml_dir = Path(__file__).resolve().parents[2] / "ML"
    if str(ml_dir) not in sys.path:
        sys.path.insert(0, str(ml_dir))
    from src.models.cnn_transformer import build_model

    cfg = {
        "data": {"task_mode": "binary"},
        "model": {
            "name": "cnn_transformer",
            "num_classes": 1,
            "dropout": 0.1,
            "in_channels": 1,
            "aux_features": 0,
            "cnn_transformer": {
                "global_channels": [4, 8],
                "local_channels": [4, 8],
                "kernel_size": 3,
                "d_model": 16,
                "nhead": 2,
                "num_layers": 1,
                "dim_feedforward": 32,
                "global_pool_tokens": 8,
                "local_pool_tokens": 4,
                "fc_dim": 16,
            },
        },
        "preprocessing": {
            "global_bins": 2001,
            "local_bins": 201,
            "local_half_width_durations": 4.0,
        },
    }
    model = build_model(cfg)
    ckpt_path = tmp_path / "tiny.pt"
    torch.save(
        {
            "model_name": "cnn_transformer",
            "config": cfg,
            "model_state_dict": model.state_dict(),
        },
        ckpt_path,
    )

    adapter = MLClassifierAdapter(checkpoint_path=ckpt_path, config_path=None)
    assert adapter.is_model_loaded is True

    g_view = np.zeros(2001, dtype=np.float32)
    l_view = np.zeros(201, dtype=np.float32)
    bls, checks, geom = _sample_bls_and_vetting(warn=False)
    res = adapter.score(g_view, l_view, bls, checks, geom)

    assert res.model_source == "pytorch_checkpoint"
    assert 0.0 <= res.confidence <= 100.0
    assert 0.0 <= res.eb_prob <= 100.0
    assert 0.0 <= res.other_prob <= 100.0
    assert "CONFIRMED" not in res.status_label.upper()


def test_seed_demo_dataset_and_mast_offline_fallback(tmp_path, monkeypatch):
    store = LocalStore(tmp_path)
    targets = asyncio.run(seed_demo_dataset(tmp_path, store))
    assert len(targets) == 15
    assert any(t.id == "kepler-10" for t in targets)
    assert any(t.status == "warn" for t in targets)
    assert all("CONFIRMED" not in t.statusLabel.upper() for t in targets)

    import app.services.mast_fetcher as mf

    def _timeout(*args, **kwargs):
        raise TimeoutError("MAST timed out")

    monkeypatch.setattr(mf, "_query_mast_sync", _timeout)

    resolved_demo = resolve_target("Kepler-10")
    fetched = fetch_light_curve(resolved_demo, cache_dir=tmp_path)
    assert fetched.source == "cache"
    assert len(fetched.time) >= 50

    resolved_unknown = resolve_target("TIC 999999999999")
    with pytest.raises(TargetFetchError):
        fetch_light_curve(resolved_unknown, cache_dir=tmp_path)
