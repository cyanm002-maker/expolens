"""Light-curve cleaning, Savitzky-Golay detrending, and ML dual-view generation."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.signal import savgol_filter


@dataclass
class PreprocessedCurve:
    """Cleaned, detrended, and clipped photometry with optional uncertainty and centroid arrays."""

    time: np.ndarray
    raw_flux: np.ndarray
    detrended_flux_ppm: np.ndarray
    flux_err: np.ndarray | None = None
    centr_x: np.ndarray | None = None
    centr_y: np.ndarray | None = None


def _filter_finite(
    time: np.ndarray,
    flux: np.ndarray,
    flux_err: np.ndarray | None = None,
    centr_x: np.ndarray | None = None,
    centr_y: np.ndarray | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray | None, np.ndarray | None, np.ndarray | None]:
    t = np.asarray(time, dtype=np.float64)
    f = np.asarray(flux, dtype=np.float64)
    if t.shape != f.shape:
        raise ValueError(f"time shape {t.shape} does not match flux shape {f.shape}")

    mask = np.isfinite(t) & np.isfinite(f)
    err_out: np.ndarray | None = None
    if flux_err is not None:
        e = np.asarray(flux_err, dtype=np.float64)
        if e.shape != t.shape:
            raise ValueError(f"flux_err shape {e.shape} does not match time shape {t.shape}")
        err_out = np.where(np.isfinite(e) & (e >= 0.0), e, 0.0)

    cx_out = np.asarray(centr_x, dtype=np.float64) if centr_x is not None else None
    cy_out = np.asarray(centr_y, dtype=np.float64) if centr_y is not None else None

    t = t[mask]
    f = f[mask]
    order = np.argsort(t)
    t = t[order]
    f = f[order]

    if err_out is not None:
        err_out = err_out[mask][order]
    if cx_out is not None and cx_out.shape == mask.shape:
        cx_out = cx_out[mask][order]
    else:
        cx_out = None
    if cy_out is not None and cy_out.shape == mask.shape:
        cy_out = cy_out[mask][order]
    else:
        cy_out = None

    return t, f, err_out, cx_out, cy_out


def preprocess_light_curve(
    time: np.ndarray,
    flux: np.ndarray,
    flux_err: np.ndarray | None = None,
    centr_x: np.ndarray | None = None,
    centr_y: np.ndarray | None = None,
    detrend_window_length: int = 101,
    detrend_polyorder: int = 2,
    sigma_clip_high: float = 3.0,
) -> PreprocessedCurve:
    """Clean NaNs, detrend stellar variability, clip upward outliers, and scale to ppm."""
    t, f, err, cx, cy = _filter_finite(time, flux, flux_err, centr_x, centr_y)
    if len(t) < 50:
        raise ValueError(f"At least 50 valid cadences are required after NaN removal (got {len(t)}).")

    med = float(np.median(f))
    if abs(med) < 1e-12:
        raw_ppm = (f - med) * 1e6
        err_ppm = err * 1e6 if err is not None else None
    else:
        raw_ppm = (f / med - 1.0) * 1e6
        err_ppm = (err / abs(med)) * 1e6 if err is not None else None

    win = min(int(detrend_window_length), len(raw_ppm))
    if win % 2 == 0:
        win -= 1
    win = max(5, win)
    poly = min(int(detrend_polyorder), win - 1)

    trend_ppm = savgol_filter(raw_ppm, window_length=win, polyorder=poly, mode="interp")
    detrended_ppm = raw_ppm - trend_ppm
    detrended_ppm = detrended_ppm - float(np.median(detrended_ppm))

    mad = float(np.median(np.abs(detrended_ppm))) * 1.4826
    if mad > 1e-9 and sigma_clip_high > 0:
        keep = detrended_ppm <= sigma_clip_high * mad
        if int(np.sum(keep)) >= 50:
            t = t[keep]
            raw_ppm = raw_ppm[keep]
            detrended_ppm = detrended_ppm[keep]
            if err_ppm is not None:
                err_ppm = err_ppm[keep]
            if cx is not None:
                cx = cx[keep]
            if cy is not None:
                cy = cy[keep]

    detrended_ppm = detrended_ppm - float(np.median(detrended_ppm))
    return PreprocessedCurve(
        time=t,
        raw_flux=raw_ppm,
        detrended_flux_ppm=detrended_ppm,
        flux_err=err_ppm,
        centr_x=cx,
        centr_y=cy,
    )


def fold_phase(time: np.ndarray, period: float, t0: float) -> np.ndarray:
    """Fold timestamps onto orbital phase in [-0.5, 0.5] centered at t0."""
    if not np.isfinite(period) or period <= 0.0:
        raise ValueError(f"Period must be positive and finite (got {period}).")
    return ((np.asarray(time, dtype=np.float64) - t0 + 0.5 * period) % period) / period - 0.5


def bin_phase_curve(
    phase: np.ndarray,
    flux: np.ndarray,
    num_bins: int,
    view_min: float,
    view_max: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Bin phase-folded flux into uniform bins and linearly interpolate empty bins."""
    edges = np.linspace(view_min, view_max, num_bins + 1)
    centers = 0.5 * (edges[:-1] + edges[1:])
    binned = np.full(num_bins, np.nan, dtype=np.float64)

    in_range = (phase >= view_min) & (phase <= view_max)
    if np.any(in_range):
        idx = np.clip(np.digitize(phase[in_range], edges) - 1, 0, num_bins - 1)
        vals = flux[in_range]
        for b in range(num_bins):
            sel = idx == b
            if np.any(sel):
                binned[b] = float(np.median(vals[sel]))

    valid = np.isfinite(binned)
    if not np.any(valid):
        return centers, np.zeros(num_bins, dtype=np.float64)
    if not np.all(valid):
        binned = np.interp(centers, centers[valid], binned[valid])
    return centers, binned


def normalize_view(view: np.ndarray) -> np.ndarray:
    """Normalize a binned view so median is 0.0 and deepest dip is -1.0."""
    arr = np.asarray(view, dtype=np.float32)
    centered = arr - float(np.median(arr))
    min_val = float(np.min(centered))
    if min_val < -1e-12:
        return (centered / abs(min_val)).astype(np.float32)
    return np.zeros_like(centered, dtype=np.float32)


def build_global_local_views(
    time: np.ndarray,
    detrended_flux: np.ndarray,
    period: float,
    t0: float,
    duration_hours: float,
    global_bins: int = 2001,
    local_bins: int = 201,
    local_half_width_durations: float = 4.0,
) -> dict[str, np.ndarray]:
    """Generate ML-ready normalized global (2001-bin) and local (201-bin) phase views."""
    phase = fold_phase(time, period=period, t0=t0)
    order = np.argsort(phase)
    p_sorted = phase[order]
    f_sorted = np.asarray(detrended_flux, dtype=np.float64)[order]

    p_global, f_global = bin_phase_curve(p_sorted, f_sorted, global_bins, -0.5, 0.5)
    dur_phase = max(1e-4, (duration_hours / 24.0) / period)
    half_w = min(0.5, max(0.015, local_half_width_durations * dur_phase))
    p_local, f_local = bin_phase_curve(p_sorted, f_sorted, local_bins, -half_w, half_w)

    return {
        "phase_global": p_global,
        "phase_local": p_local,
        "global_flux_ppm": f_global,
        "local_flux_ppm": f_local,
        "global_view": normalize_view(f_global),
        "local_view": normalize_view(f_local),
    }
