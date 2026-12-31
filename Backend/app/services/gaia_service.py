"""Gaia DR3 cross-match, planet radius, and habitable-zone insolation calculations."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeout
import math

import numpy as np

from app.schemas.target import GaiaDR3Info, StellarContext

_SOLAR_TO_EARTH_RADIUS = 109.076
_SOLAR_RADIUS_IN_AU = 0.00465047


def estimate_planet_radius_earth(
    depth_ppm: float,
    stellar_radius_solar: float,
    depth_err_ppm: float = 0.0,
) -> tuple[float, float]:
    """Compute Rp = R* * sqrt(depth) in Earth radii with propagated uncertainty."""
    depth_frac = max(0.0, float(depth_ppm)) * 1e-6
    r_star = max(0.05, float(stellar_radius_solar))
    rp = r_star * _SOLAR_TO_EARTH_RADIUS * math.sqrt(depth_frac)
    if rp <= 0.0:
        return 0.0, 0.0
    rel_depth_err = (float(depth_err_ppm) / max(float(depth_ppm), 1.0)) if depth_err_ppm > 0 else 0.1
    rp_err = max(0.01, rp * math.hypot(0.5 * rel_depth_err, 0.05))
    return round(rp, 2), round(rp_err, 2)


def compute_insolation_and_hz(
    teff_k: float,
    radius_solar: float,
    mass_solar: float,
    period_days: float,
) -> dict[str, float]:
    """Compute semi-major axis (AU), insolation (S/S_earth), Teq (K), and HZ bounds (AU)."""
    teff = max(2200.0, float(teff_k))
    r_star = max(0.08, float(radius_solar))
    m_star = max(0.07, float(mass_solar))
    p_years = max(1e-4, float(period_days) / 365.25)

    semi_major_au = (m_star * (p_years**2)) ** (1.0 / 3.0)
    lum_solar = (r_star**2) * ((teff / 5778.0) ** 4)
    insolation = lum_solar / max(semi_major_au**2, 1e-8)

    # Zero-Bond-albedo ~0.3 equilibrium temperature
    eq_temp_k = teff * math.sqrt((r_star * _SOLAR_RADIUS_IN_AU) / (2.0 * max(semi_major_au, 1e-6))) * (0.7**0.25)

    # Kopparapu et al. (2013/2014) moist/runaway greenhouse conservative HZ bounds
    t_star = max(-3200.0, min(1400.0, teff - 5780.0))
    s_inner = max(0.2, 1.107 + 1.332e-4 * t_star + 1.580e-8 * (t_star**2))
    s_outer = max(0.08, 0.356 + 6.171e-5 * t_star + 1.698e-9 * (t_star**2))
    hz_inner_au = math.sqrt(lum_solar / s_inner)
    hz_outer_au = math.sqrt(lum_solar / s_outer)

    return {
        "semiMajorAu": round(semi_major_au, 4),
        "eqTempK": int(round(eq_temp_k)),
        "insolationEarth": round(insolation, 3),
        "hzInnerAu": round(hz_inner_au, 3),
        "hzOuterAu": round(hz_outer_au, 3),
    }


def _spectral_type_from_teff(teff_k: float) -> str:
    if teff_k >= 7300:
        return "A-type"
    if teff_k >= 6000:
        return "F-type"
    if teff_k >= 5300:
        return "G-type"
    if teff_k >= 3900:
        return "K-type"
    return "M-type"


def _safe_gaia_float(row: object, colnames: list[str], col: str) -> float | None:
    if col not in colnames:
        return None
    val = row[col]
    if np.ma.is_masked(val):
        return None
    try:
        fval = float(val)
    except (TypeError, ValueError):
        return None
    return fval if math.isfinite(fval) else None


def _query_gaia_tap_sync(ra_deg: float, dec_deg: float, timeout_s: float) -> dict[str, float | str | None] | None:
    from astropy import units as u
    from astropy.coordinates import SkyCoord
    from astroquery.gaia import Gaia, conf as gaia_conf

    gaia_conf.timeout = max(1, int(round(timeout_s)))
    Gaia.MAIN_GAIA_TABLE = "gaiadr3.gaia_source"
    Gaia.ROW_LIMIT = 5
    coord = SkyCoord(ra=ra_deg * u.deg, dec=dec_deg * u.deg, frame="icrs")
    job = Gaia.cone_search_async(coord, radius=5.0 * u.arcsec)
    table = job.get_results()
    if table is None or len(table) == 0:
        return None

    row = table[0]
    colnames = list(table.colnames)
    source_id = str(row["SOURCE_ID"]) if "SOURCE_ID" in colnames else str(row["source_id"])
    ruwe_raw = _safe_gaia_float(row, colnames, "ruwe")
    plx_raw = _safe_gaia_float(row, colnames, "parallax")
    pm_raw = _safe_gaia_float(row, colnames, "pm")
    teff_raw = _safe_gaia_float(row, colnames, "teff_gspphot")
    mag_raw = _safe_gaia_float(row, colnames, "phot_g_mean_mag")
    crowding = max(0.5, round(1.0 - 0.08 * max(0, len(table) - 1), 2))
    return {
        "sourceId": source_id,
        "ruwe": round(ruwe_raw, 2) if ruwe_raw is not None else None,
        "parallaxMas": round(plx_raw, 2) if (plx_raw is not None and plx_raw > 0.0) else None,
        "properMotionMasYr": round(pm_raw, 1) if pm_raw is not None else None,
        "teffK": teff_raw,
        "magnitude": round(mag_raw, 2) if mag_raw is not None else None,
        "crowding": crowding,
    }


def query_gaia_dr3(
    ra_deg: float | None,
    dec_deg: float | None,
    target_query: str,
    cached_gaia: GaiaDR3Info | None = None,
    cached_stellar: StellarContext | None = None,
    timeout_s: float = 15.0,
) -> tuple[GaiaDR3Info, StellarContext]:
    """Query Gaia DR3 astrometry with non-blocking timeout and cached/baseline fallback."""
    if ra_deg is not None and dec_deg is not None:
        pool = ThreadPoolExecutor(max_workers=1)
        res = None
        try:
            fut = pool.submit(_query_gaia_tap_sync, ra_deg, dec_deg, timeout_s)
            res = fut.result(timeout=timeout_s)
        except (FuturesTimeout, Exception):
            res = None
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

        if res is not None:
            ruwe = res["ruwe"]
            plx = res["parallaxMas"]
            dist_ly = (
                round((1000.0 / float(plx)) * 3.26156, 1)
                if (plx is not None and float(plx) > 0.0)
                else (cached_stellar.distanceLy if cached_stellar else 500.0)
            )
            teff_val = res["teffK"]
            teff = int(round(float(teff_val))) if teff_val is not None else (
                int(cached_stellar.teffK) if cached_stellar else 5778
            )
            r_sol = cached_stellar.radiusSolar if cached_stellar else round(max(0.15, (teff / 5778.0) ** 0.8), 2)
            m_sol = cached_stellar.massSolar if cached_stellar else round(max(0.1, (teff / 5778.0) ** 0.9), 2)
            crowding = float(res["crowding"])

            if ruwe is not None and float(ruwe) > 1.4:
                status = "warn"
                note = f"Elevated RUWE ({float(ruwe):.2f}) indicates potential unresolved binary companion."
            elif ruwe is None or plx is None or crowding < 0.9:
                status = "review"
                note = f"Partial Gaia DR3 astrometry for {target_query} (missing RUWE/parallax or crowded field)."
            else:
                status = "verified"
                note = f"Gaia DR3 astrometry cross-matched for {target_query} (RUWE {float(ruwe):.2f})."

            gaia = GaiaDR3Info(
                sourceId=str(res["sourceId"]),
                ruwe=float(ruwe) if ruwe is not None else None,
                parallaxMas=float(plx) if plx is not None else None,
                properMotionMasYr=float(res["properMotionMasYr"]) if res["properMotionMasYr"] is not None else None,
                crowding=crowding,
                status=status,
                note=note,
            )
            stellar = StellarContext(
                spectralType=cached_stellar.spectralType if cached_stellar else _spectral_type_from_teff(teff),
                teffK=teff,
                radiusSolar=r_sol,
                massSolar=m_sol,
                logG=cached_stellar.logG if cached_stellar else 4.4,
                metallicity=cached_stellar.metallicity if cached_stellar else 0.0,
                distanceLy=dist_ly,
                magnitude=float(res["magnitude"]) if res["magnitude"] is not None else (
                    cached_stellar.magnitude if cached_stellar else 12.0
                ),
                hzInnerAu=cached_stellar.hzInnerAu if cached_stellar else 0.95,
                hzOuterAu=cached_stellar.hzOuterAu if cached_stellar else 1.67,
                semiMajorAu=cached_stellar.semiMajorAu if cached_stellar else 0.05,
                insolationEarth=cached_stellar.insolationEarth if cached_stellar else None,
            )
            return gaia, stellar

    if cached_gaia is not None and cached_stellar is not None:
        return cached_gaia, cached_stellar

    fallback_gaia = GaiaDR3Info(
        sourceId="unavailable",
        ruwe=None,
        parallaxMas=None,
        properMotionMasYr=None,
        crowding=0.95,
        status="review",
        note=f"Gaia DR3 TAP unavailable or timed out for {target_query}; using baseline stellar priors.",
    )
    fallback_stellar = cached_stellar or StellarContext(
        spectralType="G-type",
        teffK=5778,
        radiusSolar=1.0,
        massSolar=1.0,
        logG=4.44,
        metallicity=0.0,
        distanceLy=500.0,
        magnitude=12.0,
        hzInnerAu=0.95,
        hzOuterAu=1.67,
        semiMajorAu=0.05,
        insolationEarth=None,
    )
    return fallback_gaia, fallback_stellar
