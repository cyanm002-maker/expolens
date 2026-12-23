"""Unit tests for light-curve preprocessing and leak-free KOI splitting."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.data.preprocess import (
    assign_labels,
    bin_light_curve,
    clip_outliers,
    create_global_local_views,
    detrend_flux,
    fold_light_curve,
    normalize_view,
    remove_nans_and_nonfinite,
    split_catalog_by_group,
)


def _make_synthetic_transit_curve(
    period: float = 4.0,
    t0: float = 2.0,
    duration_hours: float = 3.0,
    depth: float = 0.005,
    noise_std: float = 0.0002,
    seed: int = 0,
) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    time = np.arange(0.0, 40.0, 0.02, dtype=np.float64)
    baseline = 1.0 + 0.0015 * np.sin(2.0 * np.pi * time / 14.0)
    phase = ((time - t0 + 0.5 * period) % period) / period - 0.5
    dur_phase = (duration_hours / 24.0) / period
    transit = np.where(np.abs(phase) < dur_phase * 0.5, -depth, 0.0)
    flux = baseline + transit + rng.normal(0.0, noise_std, size=len(time))
    return time, flux


def test_remove_nans_and_nonfinite_sorts_and_filters() -> None:
    time = np.array([3.0, np.nan, 1.0, 2.0, np.inf])
    flux = np.array([1.0, 1.0, 0.99, np.nan, 1.0])
    err = np.array([0.01, 0.01, 0.01, 0.01, -0.5])

    t_c, f_c, e_c = remove_nans_and_nonfinite(time, flux, err)
    assert np.array_equal(t_c, np.array([1.0, 3.0]))
    assert np.array_equal(f_c, np.array([0.99, 1.0]))
    assert e_c is not None and np.all(e_c >= 0.0)


def test_remove_nans_raises_on_mismatched_flux_err_shape() -> None:
    with pytest.raises(ValueError, match="does not match"):
        remove_nans_and_nonfinite(np.array([1.0, 2.0]), np.array([1.0, 1.0]), np.array([0.1]))


def test_clip_outliers_rejects_flares_but_preserves_transits() -> None:
    rng = np.random.default_rng(1)
    flux = rng.normal(0.0, 0.0002, size=500)
    flux[50] = 0.015    # cosmic ray / upward flare
    flux[200] = -0.010  # deep high-SNR transit / eclipsing binary dip (50 sigma down)

    mask = clip_outliers(flux, sigma_high=3.0)
    assert not mask[50]
    assert mask[200]

    # Explicit finite sigma_low still clips extreme negative glitches when requested
    strict_mask = clip_outliers(flux, sigma_low=20.0, sigma_high=3.0)
    assert not strict_mask[200]


def test_clip_outliers_constant_array_returns_all_true() -> None:
    flux = np.ones(20, dtype=np.float64)
    assert np.all(clip_outliers(flux))


def test_detrend_flux_removes_slow_trend_and_keeps_transit() -> None:
    time, flux = _make_synthetic_transit_curve(depth=0.006, noise_std=0.0001, seed=7)
    rel = detrend_flux(time, flux, window_length=151, polyorder=2)

    assert rel.shape == flux.shape
    assert np.all(np.isfinite(rel))
    # Out-of-transit scatter should drop substantially after removing sinusoid
    assert np.median(np.abs(rel)) < 0.0005
    # Transit dip should still be strongly negative
    assert np.min(rel) < -0.004


def test_fold_light_curve_centers_transit_at_zero() -> None:
    period, t0 = 3.5, 1.25
    time = np.array([t0 - period, t0, t0 + period, t0 + 0.5 * period])
    flux = np.array([0.99, 0.99, 0.99, 1.0])

    phase, sorted_flux = fold_light_curve(time, flux, period=period, t0=t0)
    assert np.all((phase >= -0.5) & (phase <= 0.5))
    assert np.all(np.diff(phase) >= 0.0)
    assert np.isclose(np.min(np.abs(phase)), 0.0, atol=1e-9)
    assert sorted_flux.shape == flux.shape


def test_fold_light_curve_rejects_invalid_period() -> None:
    with pytest.raises(ValueError, match="positive finite"):
        fold_light_curve(np.array([1.0, 2.0]), np.array([1.0, 1.0]), period=0.0, t0=0.0)


def test_bin_light_curve_interpolates_empty_bins() -> None:
    phase = np.array([-0.4, 0.0, 0.4])
    flux = np.array([0.0, -1.0, 0.0])

    centers, binned = bin_light_curve(phase, flux, num_bins=21, view_min=-0.5, view_max=0.5)
    assert centers.shape == (21,)
    assert binned.shape == (21,)
    assert np.all(np.isfinite(binned))
    assert binned[10] < -0.8


def test_normalize_view_scales_transit_to_minus_one() -> None:
    raw = np.array([0.002, 0.002, 0.002, -0.003, 0.002, 0.002])
    norm = normalize_view(raw)
    assert np.isclose(np.median(norm), 0.0, atol=1e-6)
    assert np.isclose(np.min(norm), -1.0, atol=1e-6)

    flat = np.full(10, 1.5)
    assert np.allclose(normalize_view(flat), 0.0)


def test_create_global_local_views_shapes_and_transit_dip() -> None:
    time, flux = _make_synthetic_transit_curve(period=4.0, t0=2.0, duration_hours=3.0, depth=0.005, seed=11)
    # Inject a few NaNs and an upward cosmic-ray spike
    flux[10] = np.nan
    flux[25] = 1.05

    views = create_global_local_views(
        time=time,
        flux=flux,
        period=4.0,
        t0=2.0,
        duration_hours=3.0,
        global_bins=2001,
        local_bins=201,
    )
    assert views["global_view"].shape == (2001,)
    assert views["local_view"].shape == (201,)
    assert np.all(np.isfinite(views["global_view"]))
    assert np.all(np.isfinite(views["local_view"]))
    # Minimum dip should sit near orbital phase 0.0 (middle of both views)
    global_min_phase = views["phase_global"][int(np.argmin(views["global_view"]))]
    local_min_phase = views["phase_local"][int(np.argmin(views["local_view"]))]
    assert abs(global_min_phase) < 0.03
    assert abs(local_min_phase) < 0.03


def test_assign_labels_binary_and_multiclass() -> None:
    df = pd.DataFrame(
        {
            "koi_disposition": ["CONFIRMED", "FALSE POSITIVE", "FALSE POSITIVE", "CANDIDATE"],
            "koi_fpflag_ss": [0, 1, 0, 0],
        }
    )
    binary = assign_labels(df, task_mode="binary")
    assert binary["label"].iloc[0] == 1
    assert binary["label"].iloc[1] == 0
    assert binary["label"].iloc[2] == 0
    assert pd.isna(binary["label"].iloc[3])

    multi = assign_labels(df, task_mode="multiclass")
    assert multi["label"].iloc[0] == 0
    assert multi["label"].iloc[1] == 1
    assert multi["label"].iloc[2] == 2
    assert pd.isna(multi["label"].iloc[3])


def test_split_catalog_by_group_prevents_kepid_leakage() -> None:
    # 20 unique host stars, 2 KOIs each -> 40 labeled rows
    kepids = np.repeat(np.arange(1000, 1020), 2)
    labels = np.tile([1, 1, 0, 0], 10)
    df = pd.DataFrame({"kepid": kepids, "label": labels})

    splits = split_catalog_by_group(df, train_ratio=0.7, val_ratio=0.15, test_ratio=0.15, seed=42)
    df["split"] = splits

    train_ids = set(df.loc[df["split"] == "train", "kepid"])
    val_ids = set(df.loc[df["split"] == "val", "kepid"])
    test_ids = set(df.loc[df["split"] == "test", "kepid"])

    assert train_ids.isdisjoint(val_ids)
    assert train_ids.isdisjoint(test_ids)
    assert val_ids.isdisjoint(test_ids)
    assert len(train_ids) > 0 and len(val_ids) > 0 and len(test_ids) > 0
