import numpy as np
import pytest

from app.services.bls_service import fold_for_ui, run_bls
from app.services.preprocess import build_global_local_views, preprocess_light_curve


def _inject_box_transit(
    period: float = 3.5,
    t0: float = 1.2,
    duration_hours: float = 2.4,
    depth_ppm: float = 1500.0,
    noise_ppm: float = 120.0,
    days: float = 28.0,
    cadence_days: float = 0.02,
    seed: int = 42,
) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    time = np.arange(0.0, days, cadence_days, dtype=np.float64)
    trend = 1.0 + 0.002 * np.sin(2.0 * np.pi * time / 11.0)
    phase = ((time - t0 + 0.5 * period) % period) / period - 0.5
    dur_phase = (duration_hours / 24.0) / period
    transit = np.where(np.abs(phase) <= 0.5 * dur_phase, -(depth_ppm * 1e-6), 0.0)
    noise = rng.normal(0.0, noise_ppm * 1e-6, size=len(time))
    return time, trend + transit + noise


def test_bls_recovers_injected_transit():
    time, flux = _inject_box_transit(
        period=3.5, t0=1.2, duration_hours=2.4, depth_ppm=1500.0, noise_ppm=100.0
    )
    prep = preprocess_light_curve(time, flux)
    bls = run_bls(prep.time, prep.detrended_flux_ppm, min_period=0.5, max_period=15.0)

    assert abs(bls.period - 3.5) < 0.02
    assert abs(bls.depth_ppm - 1500.0) / 1500.0 < 0.25
    assert bls.snr > 7.1
    assert any(pt["isPeak"] for pt in bls.periodogram)


def test_refold_at_detuned_period_smears_transit_depth():
    time, flux = _inject_box_transit(
        period=3.5, t0=1.2, duration_hours=2.4, depth_ppm=1500.0, noise_ppm=80.0
    )
    prep = preprocess_light_curve(time, flux)
    bls = run_bls(prep.time, prep.detrended_flux_ppm, min_period=0.5, max_period=15.0)

    aligned = fold_for_ui(prep.time, prep.detrended_flux_ppm, bls.period, bls.t0, bls.duration_hours)
    detuned = fold_for_ui(prep.time, prep.detrended_flux_ppm, 3.9, bls.t0, bls.duration_hours)

    aligned_min = min(b["flux"] for b in aligned["bins"])
    detuned_min = min(b["flux"] for b in detuned["bins"])
    assert aligned_min < -900.0
    assert abs(detuned_min) < abs(aligned_min) * 0.6


def test_build_global_local_views_shapes_and_normalization():
    time, flux = _inject_box_transit(period=3.5, t0=1.2, duration_hours=2.4, depth_ppm=1500.0)
    prep = preprocess_light_curve(time, flux)
    views = build_global_local_views(
        prep.time,
        prep.detrended_flux_ppm,
        period=3.5,
        t0=1.2,
        duration_hours=2.4,
    )
    assert views["global_view"].shape == (2001,)
    assert views["local_view"].shape == (201,)
    assert np.all(np.isfinite(views["global_view"]))
    assert np.all(np.isfinite(views["local_view"]))
    assert np.isclose(np.min(views["local_view"]), -1.0, atol=1e-4)


def test_preprocess_handles_short_and_nan_curves():
    rng = np.random.default_rng(7)
    time = np.linspace(0.0, 5.0, 70)
    flux = 1.0 + rng.normal(0.0, 1e-4, size=70)
    flux[:10] = np.nan

    prep = preprocess_light_curve(time, flux)
    assert len(prep.time) == 60
    assert np.all(np.isfinite(prep.detrended_flux_ppm))

    short_t = np.linspace(0.0, 1.0, 30)
    short_f = np.ones(30)
    with pytest.raises(ValueError, match="50"):
        preprocess_light_curve(short_t, short_f)


def test_bls_handles_flat_pure_noise_without_nans():
    rng = np.random.default_rng(99)
    time = np.arange(0.0, 15.0, 0.02)
    flux_ppm = rng.normal(0.0, 80.0, size=len(time))
    bls = run_bls(time, flux_ppm, min_period=0.5, max_period=8.0)

    assert np.isfinite(bls.period)
    assert np.isfinite(bls.snr) and bls.snr >= 0.0
    assert len(bls.periodogram) > 0
    assert all(np.isfinite(p["power"]) for p in bls.periodogram)
