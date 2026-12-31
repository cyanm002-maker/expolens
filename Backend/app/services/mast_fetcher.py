"""MAST / Lightkurve fetcher with disk-backed NPZ caching and demo fallbacks."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeout
from dataclasses import dataclass
import os
from pathlib import Path
import time as pytime
from typing import Any, Literal
from uuid import uuid4

import numpy as np

from .target_resolver import ResolvedTarget, parse_quarter_number


class TargetFetchError(RuntimeError):
    """Raised when a target light curve cannot be retrieved from cache or MAST."""


@dataclass
class FetchedLightCurve:
    """Raw light-curve arrays plus cache/provenance metadata."""

    time: np.ndarray
    flux: np.ndarray
    flux_err: np.ndarray | None
    centr_x: np.ndarray | None
    centr_y: np.ndarray | None
    ra_deg: float | None
    dec_deg: float | None
    source: Literal["cache", "mast"]
    cache_key: str
    mission: str
    quarter: str
    quarter_short: str


def cache_key_for(resolved: ResolvedTarget) -> str:
    """Scope cache key by target, mission, and quarter/sector."""
    return f"{resolved.id}_{resolved.mission.lower()}_{resolved.quarter_short.lower()}"


def _npz_path(cache_dir: Path, key: str) -> Path:
    return Path(cache_dir) / "views" / f"{key}.npz"


def _atomic_save_npz(target_path: Path, payload: dict[str, Any]) -> None:
    tmp_path = target_path.with_name(f"{target_path.stem}.{os.getpid()}.{uuid4().hex[:6]}.tmp.npz")
    with open(tmp_path, "wb") as f:
        np.savez_compressed(f, **payload)
    for attempt in range(6):
        try:
            os.replace(tmp_path, target_path)
            return
        except PermissionError:
            if attempt == 5:
                if tmp_path.exists():
                    tmp_path.unlink(missing_ok=True)
                raise
            pytime.sleep(0.05)


def save_curve_cache(
    cache_dir: Path,
    cache_key: str,
    time: np.ndarray,
    flux: np.ndarray,
    flux_err: np.ndarray | None = None,
    centr_x: np.ndarray | None = None,
    centr_y: np.ndarray | None = None,
    ra_deg: float | None = None,
    dec_deg: float | None = None,
    mission: str = "TESS",
    quarter: str = "All",
    quarter_short: str = "ALL",
    also_alias_key: str | None = None,
) -> Path:
    """Persist light-curve arrays atomically as compressed NPZ under `cache_dir/views/`."""
    views_dir = Path(cache_dir) / "views"
    views_dir.mkdir(parents=True, exist_ok=True)
    payload: dict[str, Any] = {
        "time": np.asarray(time, dtype=np.float64),
        "flux": np.asarray(flux, dtype=np.float64),
        "ra_deg": np.array([ra_deg if ra_deg is not None else np.nan], dtype=np.float64),
        "dec_deg": np.array([dec_deg if dec_deg is not None else np.nan], dtype=np.float64),
        "mission": np.array([mission]),
        "quarter": np.array([quarter]),
        "quarter_short": np.array([quarter_short]),
    }
    if flux_err is not None:
        payload["flux_err"] = np.asarray(flux_err, dtype=np.float64)
    if centr_x is not None:
        payload["centr_x"] = np.asarray(centr_x, dtype=np.float64)
    if centr_y is not None:
        payload["centr_y"] = np.asarray(centr_y, dtype=np.float64)

    out_path = _npz_path(cache_dir, cache_key)
    _atomic_save_npz(out_path, payload)

    if also_alias_key and also_alias_key != cache_key:
        alias_path = _npz_path(cache_dir, also_alias_key)
        if quarter_short.upper() == "ALL" or not alias_path.exists():
            _atomic_save_npz(alias_path, payload)

    return out_path


def load_curve_cache(
    cache_dir: Path,
    cache_key: str,
    fallback_keys: list[str] | None = None,
) -> FetchedLightCurve | None:
    """Load cached light-curve NPZ if present for `cache_key` or fallback alias."""
    candidates = [cache_key] + (fallback_keys or [])
    for key in candidates:
        path = _npz_path(cache_dir, key)
        if not path.exists():
            continue
        with np.load(path, allow_pickle=False) as data:
            time_arr = np.asarray(data["time"], dtype=np.float64)
            flux_arr = np.asarray(data["flux"], dtype=np.float64)
            err_arr = np.asarray(data["flux_err"], dtype=np.float64) if "flux_err" in data.files else None
            cx_arr = np.asarray(data["centr_x"], dtype=np.float64) if "centr_x" in data.files else None
            cy_arr = np.asarray(data["centr_y"], dtype=np.float64) if "centr_y" in data.files else None
            ra_val = float(data["ra_deg"][0]) if "ra_deg" in data.files else float("nan")
            dec_val = float(data["dec_deg"][0]) if "dec_deg" in data.files else float("nan")
            mission = str(data["mission"][0]) if "mission" in data.files else "TESS"
            quarter = str(data["quarter"][0]) if "quarter" in data.files else "All"
            quarter_short = str(data["quarter_short"][0]) if "quarter_short" in data.files else "ALL"
        return FetchedLightCurve(
            time=time_arr,
            flux=flux_arr,
            flux_err=err_arr,
            centr_x=cx_arr,
            centr_y=cy_arr,
            ra_deg=ra_val if np.isfinite(ra_val) else None,
            dec_deg=dec_val if np.isfinite(dec_val) else None,
            source="cache",
            cache_key=key,
            mission=mission,
            quarter=quarter,
            quarter_short=quarter_short,
        )
    return None


def _query_mast_sync(
    query_str: str,
    mission: str,
    quarter_num: int | None,
    max_sectors: int,
    cache_dir: Path,
) -> dict[str, Any]:
    import lightkurve as lk

    fits_dir = Path(cache_dir) / "fits"
    fits_dir.mkdir(parents=True, exist_ok=True)

    kwargs: dict[str, Any] = {"mission": mission}
    if quarter_num is not None:
        if mission == "TESS":
            kwargs["sector"] = quarter_num
        elif mission == "K2":
            kwargs["campaign"] = quarter_num
        else:
            kwargs["quarter"] = quarter_num

    search = lk.search_lightcurve(query_str, **kwargs)
    if search is None or len(search) == 0:
        raise TargetFetchError(f"No {mission} light curves found in MAST for {query_str!r}.")

    subset = search[:max_sectors] if quarter_num is None else search[:2]
    collection = subset.download_all(download_dir=str(fits_dir))
    if collection is None or len(collection) == 0:
        raise TargetFetchError(f"Failed to download {mission} light curve files for {query_str!r}.")

    stitched = collection.stitch() if len(collection) > 1 else collection[0]
    time_arr = np.asarray(np.ma.filled(stitched.time.value, np.nan), dtype=np.float64)
    flux_arr = np.asarray(np.ma.filled(stitched.flux.value, np.nan), dtype=np.float64)
    err_arr = (
        np.asarray(np.ma.filled(stitched.flux_err.value, np.nan), dtype=np.float64)
        if hasattr(stitched, "flux_err")
        else None
    )

    cx_arr = None
    cy_arr = None
    for x_col, y_col in (("mom_centr1", "mom_centr2"), ("pos_corr1", "pos_corr2")):
        if x_col in stitched.colnames and y_col in stitched.colnames:
            cx_arr = np.asarray(np.ma.filled(stitched[x_col].value, np.nan), dtype=np.float64)
            cy_arr = np.asarray(np.ma.filled(stitched[y_col].value, np.nan), dtype=np.float64)
            break

    ra_deg = getattr(stitched, "ra", None)
    dec_deg = getattr(stitched, "dec", None)
    return {
        "time": time_arr,
        "flux": flux_arr,
        "flux_err": err_arr,
        "centr_x": cx_arr,
        "centr_y": cy_arr,
        "ra_deg": float(ra_deg) if ra_deg is not None and np.isfinite(float(ra_deg)) else None,
        "dec_deg": float(dec_deg) if dec_deg is not None and np.isfinite(float(dec_deg)) else None,
    }


def fetch_light_curve(
    resolved: ResolvedTarget,
    cache_dir: Path,
    max_sectors: int = 4,
    timeout_s: float = 15.0,
) -> FetchedLightCurve:
    """Fetch a light curve from disk cache first, else MAST via Lightkurve."""
    key = cache_key_for(resolved)
    # Only fall back to the star-level alias when no specific quarter/sector was requested
    primary_fallbacks = [resolved.id] if resolved.quarter_short == "ALL" else []
    cached = load_curve_cache(cache_dir, key, fallback_keys=primary_fallbacks)
    if cached is not None:
        return cached

    quarter_num = parse_quarter_number(resolved.quarter)
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        fut = pool.submit(
            _query_mast_sync,
            resolved.catalog_id,
            resolved.mission,
            quarter_num,
            max_sectors,
            cache_dir,
        )
        data = fut.result(timeout=timeout_s)
    except TargetFetchError:
        raise
    except FuturesTimeout as exc:
        raise TargetFetchError(
            f"MAST query timed out after {timeout_s:.1f}s for {resolved.catalog_id}."
        ) from exc
    except Exception as exc:
        raise TargetFetchError(
            f"Unable to retrieve light curve for {resolved.catalog_id}: {exc}"
        ) from exc
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    save_curve_cache(
        cache_dir=cache_dir,
        cache_key=key,
        time=data["time"],
        flux=data["flux"],
        flux_err=data["flux_err"],
        centr_x=data["centr_x"],
        centr_y=data["centr_y"],
        ra_deg=data["ra_deg"],
        dec_deg=data["dec_deg"],
        mission=resolved.mission,
        quarter=resolved.quarter,
        quarter_short=resolved.quarter_short,
        also_alias_key=resolved.id,
    )
    return FetchedLightCurve(
        time=data["time"],
        flux=data["flux"],
        flux_err=data["flux_err"],
        centr_x=data["centr_x"],
        centr_y=data["centr_y"],
        ra_deg=data["ra_deg"],
        dec_deg=data["dec_deg"],
        source="mast",
        cache_key=key,
        mission=resolved.mission,
        quarter=resolved.quarter,
        quarter_short=resolved.quarter_short,
    )
