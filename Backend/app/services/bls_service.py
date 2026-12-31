"""Astropy Box Least Squares (BLS) search and UI phase-folding service."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
from astropy.timeseries import BoxLeastSquares

from .preprocess import bin_phase_curve, fold_phase


@dataclass
class BLSResult:
    """Summary of the strongest periodic box-transit signal."""

    period: float
    period_err: float
    t0: float
    duration_hours: float
    depth_ppm: float
    depth_err: float
    snr: float
    periodogram: list[dict[str, Any]]


def _downsample_periodogram(
    periods: np.ndarray,
    powers: np.ndarray,
    peak_idx: int,
    target_points: int = 140,
) -> list[dict[str, Any]]:
    n = len(periods)
    if n == 0:
        return []

    finite_mask = np.isfinite(powers)
    clean_powers = np.where(finite_mask, np.maximum(powers, 0.0), 0.0)
    max_p = float(np.max(clean_powers))
    norm_powers = clean_powers / max_p if max_p > 1e-12 else np.zeros_like(clean_powers)

    if n <= target_points:
        indices = np.arange(n)
    else:
        indices = np.unique(np.append(np.linspace(0, n - 1, target_points, dtype=int), peak_idx))

    # Sort ascending by period (Astropy periods may be descending if frequency grid used)
    selected = sorted(indices.tolist(), key=lambda idx: float(periods[idx]))
    return [
        {
            "period": round(float(periods[idx]), 5),
            "power": round(float(norm_powers[idx]), 4),
            "isPeak": bool(idx == peak_idx),
        }
        for idx in selected
    ]


def _estimate_dy_rel(flux_rel: np.ndarray, flux_err_ppm: np.ndarray | None) -> np.ndarray:
    med_f = float(np.median(flux_rel))
    mad_rel = float(np.median(np.abs(flux_rel - med_f))) * 1.4826
    fallback_sigma = max(1e-6, mad_rel)
    if flux_err_ppm is not None and len(flux_err_ppm) == len(flux_rel):
        err_rel = np.asarray(flux_err_ppm, dtype=np.float64) * 1e-6
        pos = np.isfinite(err_rel) & (err_rel > 0.0)
        if np.any(pos):
            med_err = max(1e-6, float(np.median(err_rel[pos])))
            return np.where(pos, np.maximum(err_rel, 1e-7), med_err)
    return np.full(len(flux_rel), fallback_sigma, dtype=np.float64)


def _check_half_period_alias(
    t: np.ndarray,
    f_ppm: np.ndarray,
    best_period: float,
    best_t0: float,
    best_dur_days: float,
    p_max: float,
) -> tuple[float, float]:
    """Double period if BLS locked onto P/2 of an asymmetric eclipsing binary."""
    double_p = 2.0 * best_period
    if double_p > p_max:
        return best_period, best_t0

    phase_2p = fold_phase(t, double_p, best_t0)
    half_dur_phase = 0.5 * (best_dur_days / double_p)
    in_tr = np.abs(phase_2p) <= half_dur_phase
    oot = np.abs(phase_2p) > 2.0 * half_dur_phase
    if np.sum(oot) < 5:
        oot = ~in_tr
    oot_med = float(np.median(f_ppm[oot])) if np.any(oot) else 0.0
    oot_mad = max(1.0, float(np.median(np.abs(f_ppm[oot] - oot_med))) * 1.4826) if np.any(oot) else 100.0

    epoch_2p = np.round((t - best_t0) / double_p).astype(int)
    odd_mask = in_tr & ((epoch_2p % 2) != 0)
    even_mask = in_tr & ((epoch_2p % 2) == 0)

    # Also check phase ~0.5 on double_p (where the alternating eclipse falls if t0 was on the other half)
    alt_mask = np.abs(np.abs(phase_2p) - 0.5) <= half_dur_phase
    if np.sum(in_tr) >= 2 and np.sum(alt_mask) >= 2:
        d_prim = max(0.0, oot_med - float(np.median(f_ppm[in_tr])))
        d_sec = max(0.0, oot_med - float(np.median(f_ppm[alt_mask])))
        err_p = 1.2533 * oot_mad / np.sqrt(float(np.sum(in_tr)))
        err_s = 1.2533 * oot_mad / np.sqrt(float(np.sum(alt_mask)))
        sig = abs(d_prim - d_sec) / max(1e-6, float(np.hypot(err_p, err_s)))
        rel_diff = abs(d_prim - d_sec) / max(d_prim, d_sec, 1.0)
        if sig >= 3.0 and rel_diff >= 0.15:
            new_t0 = best_t0 + best_period if d_sec > d_prim else best_t0
            return double_p, new_t0

    if np.sum(odd_mask) >= 2 and np.sum(even_mask) >= 2:
        d_odd = max(0.0, oot_med - float(np.median(f_ppm[odd_mask])))
        d_even = max(0.0, oot_med - float(np.median(f_ppm[even_mask])))
        err_o = 1.2533 * oot_mad / np.sqrt(float(np.sum(odd_mask)))
        err_e = 1.2533 * oot_mad / np.sqrt(float(np.sum(even_mask)))
        sig_oe = abs(d_odd - d_even) / max(1e-6, float(np.hypot(err_o, err_e)))
        rel_diff = abs(d_odd - d_even) / max(d_odd, d_even, 1.0)
        if sig_oe >= 3.0 and rel_diff >= 0.15:
            return double_p, best_t0

    return best_period, best_t0


def run_bls(
    time: np.ndarray,
    flux_ppm: np.ndarray,
    min_period: float = 0.5,
    max_period: float = 40.0,
    flux_err_ppm: np.ndarray | None = None,
) -> BLSResult:
    """Run Astropy BoxLeastSquares and return best transit parameters + normalized periodogram."""
    t = np.asarray(time, dtype=np.float64)
    f_ppm = np.asarray(flux_ppm, dtype=np.float64)
    if len(t) < 10:
        raise ValueError("Need at least 10 data points to run BLS.")

    span = max(0.5, float(np.max(t) - np.min(t)))
    p_min = max(0.25, float(min_period))
    p_max = min(float(max_period), max(p_min + 0.25, 0.85 * span))
    if p_max <= p_min:
        p_min = max(0.2, 0.1 * span)
        p_max = max(p_min + 0.2, 0.85 * span)

    max_dur = min(0.35, 0.4 * p_min)
    min_dur = min(0.02, 0.25 * max_dur)
    durations = np.linspace(min_dur, max_dur, 10)

    flux_rel = f_ppm * 1e-6
    dy_rel = _estimate_dy_rel(flux_rel, flux_err_ppm)
    bls = BoxLeastSquares(t, flux_rel, dy=dy_rel)
    results = bls.autopower(
        durations,
        minimum_period=p_min,
        maximum_period=p_max,
        frequency_factor=5.0,
        objective="snr",
    )

    powers = np.asarray(results.power, dtype=np.float64)
    periods = np.asarray(results.period, dtype=np.float64)
    if not np.any(np.isfinite(powers)):
        peak_idx = 0
        best_period = float(periods[0]) if len(periods) else p_min
        best_t0 = float(t[0])
        best_dur_days = float(durations[len(durations) // 2])
        depth_ppm = 0.0
        depth_err = 0.0
        snr = 0.0
    else:
        safe_powers = np.where(np.isfinite(powers), powers, -np.inf)
        peak_idx = int(np.argmax(safe_powers))
        best_period = float(periods[peak_idx])
        best_t0 = float(results.transit_time[peak_idx])
        best_dur_days = float(results.duration[peak_idx])
        raw_depth_err = float(results.depth_err[peak_idx]) * 1e6

        best_period, best_t0 = _check_half_period_alias(
            t, f_ppm, best_period, best_t0, best_dur_days, p_max=max(float(max_period), 0.85 * span)
        )
        if len(periods) > 0:
            peak_idx = int(np.argmin(np.abs(periods - best_period)))

        depth_ppm = max(0.0, float(results.depth[peak_idx]) * 1e6)
        phase = fold_phase(t, best_period, best_t0)
        half_dur_phase = 0.5 * (best_dur_days / best_period)
        in_tr = np.abs(phase) <= half_dur_phase
        out_tr = ~in_tr
        if np.sum(in_tr) >= 2 and np.sum(out_tr) >= 5:
            out_med = float(np.median(f_ppm[out_tr]))
            out_mad = max(1.0, float(np.median(np.abs(f_ppm[out_tr] - out_med))) * 1.4826)
            measured_depth = max(0.0, out_med - float(np.median(f_ppm[in_tr])))
            if measured_depth > 0:
                depth_ppm = measured_depth
            n_in = float(np.sum(in_tr))
            depth_err = max(1.0, float(1.2533 * out_mad / np.sqrt(n_in)))
            snr = float(depth_ppm / (out_mad / np.sqrt(n_in)))
        else:
            depth_err = raw_depth_err if np.isfinite(raw_depth_err) and 0 < raw_depth_err < depth_ppm * 5.0 else max(1.0, depth_ppm * 0.1)
            raw_snr = float(results.depth_snr[peak_idx])
            snr = raw_snr if np.isfinite(raw_snr) and raw_snr >= 0 else 0.0

    # Estimate period uncertainty from grid step and baseline span
    period_err = max(1e-5, (best_period**2) / max(span * max(snr, 1.0) * 5.0, 1.0))
    periodogram = _downsample_periodogram(periods, powers, peak_idx)

    return BLSResult(
        period=round(best_period, 6),
        period_err=round(period_err, 6),
        t0=round(best_t0, 6),
        duration_hours=round(best_dur_days * 24.0, 4),
        depth_ppm=round(depth_ppm, 2),
        depth_err=round(depth_err, 2),
        snr=round(max(0.0, snr), 2),
        periodogram=periodogram,
    )


def fold_for_ui(
    time: np.ndarray,
    flux_ppm: np.ndarray,
    period: float,
    t0: float,
    duration_hours: float,
    raw_flux_ppm: np.ndarray | None = None,
) -> dict[str, Any]:
    """Build phase-folded cadences, binned curve, odd/even comparison, and continuous series."""
    t = np.asarray(time, dtype=np.float64)
    f = np.asarray(flux_ppm, dtype=np.float64)
    raw = np.asarray(raw_flux_ppm, dtype=np.float64) if raw_flux_ppm is not None else f

    phase = fold_phase(t, period=period, t0=t0)
    order = np.argsort(phase)
    p_sorted = phase[order]
    f_sorted = f[order]

    # Downsampled cadences for scatter overlay
    step = max(1, len(p_sorted) // 210)
    cadences = [
        {"phase": round(float(p), 4), "flux": round(float(fl), 2)}
        for p, fl in zip(p_sorted[::step], f_sorted[::step])
    ][:220]

    # Binned phase-folded transit curve (41 bins across [-0.48, 0.48])
    bin_centers, bin_flux = bin_phase_curve(p_sorted, f_sorted, num_bins=41, view_min=-0.48, view_max=0.48)
    dur_phase = max(0.01, (duration_hours / 24.0) / max(period, 1e-6))
    bins = [
        {
            "phase": round(float(c), 4),
            "flux": round(float(fl), 2),
            "inTransit": bool(abs(c) <= 0.55 * dur_phase),
        }
        for c, fl in zip(bin_centers, bin_flux)
    ]

    # Odd vs even transit comparison across [-0.22, 0.22]
    epoch = np.round((t - t0) / max(period, 1e-6)).astype(int)
    odd_mask = (epoch % 2) != 0
    even_mask = ~odd_mask
    oe_centers, odd_binned = bin_phase_curve(
        phase[odd_mask] if np.any(odd_mask) else p_sorted,
        f[odd_mask] if np.any(odd_mask) else f_sorted,
        num_bins=41,
        view_min=-0.22,
        view_max=0.22,
    )
    _, even_binned = bin_phase_curve(
        phase[even_mask] if np.any(even_mask) else p_sorted,
        f[even_mask] if np.any(even_mask) else f_sorted,
        num_bins=41,
        view_min=-0.22,
        view_max=0.22,
    )
    odd_even = [
        {
            "phase": round(float(c), 4),
            "odd": round(float(o), 2),
            "even": round(float(e), 2),
        }
        for c, o, e in zip(oe_centers, odd_binned, even_binned)
    ]

    # Continuous time series (downsampled to <= 220 points)
    c_step = max(1, len(t) // 220)
    continuous = [
        {
            "time": round(float(ti), 3),
            "raw": round(float(ri), 2),
            "detrended": round(float(di), 2),
            "flareId": None,
        }
        for ti, ri, di in zip(t[::c_step], raw[::c_step], f[::c_step])
    ][:220]

    return {
        "cadences": cadences,
        "bins": bins,
        "oddEven": odd_even,
        "continuous": continuous,
    }
