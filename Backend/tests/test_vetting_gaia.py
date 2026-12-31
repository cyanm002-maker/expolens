import numpy as np

from app.schemas.target import GaiaDR3Info, StellarContext
from app.services.bls_service import BLSResult
from app.services.gaia_service import (
    compute_insolation_and_hz,
    estimate_planet_radius_earth,
    query_gaia_dr3,
)
from app.services.vetting_service import vet_candidate


def _synthetic_folded_curve(
    period: float = 4.0,
    t0: float = 1.0,
    duration_hours: float = 2.4,
    odd_depth_ppm: float = 1000.0,
    even_depth_ppm: float = 1000.0,
    secondary_depth_ppm: float = 0.0,
    v_shaped: bool = False,
    noise_ppm: float = 40.0,
    seed: int = 12,
) -> tuple[np.ndarray, np.ndarray, BLSResult]:
    rng = np.random.default_rng(seed)
    time = np.arange(0.0, 32.0, 0.015, dtype=np.float64)
    phase = ((time - t0 + 0.5 * period) % period) / period - 0.5
    dur_phase = (duration_hours / 24.0) / period
    half_w = 0.5 * dur_phase

    epoch = np.round((time - t0) / period).astype(int)
    depths = np.where((epoch % 2) != 0, odd_depth_ppm, even_depth_ppm)

    flux = rng.normal(0.0, noise_ppm, size=len(time))
    in_tr = np.abs(phase) <= half_w
    if v_shaped:
        profile = np.maximum(0.0, 1.0 - np.abs(phase) / half_w)
        flux = flux - depths * profile
    else:
        flux = np.where(in_tr, flux - depths, flux)

    if secondary_depth_ppm > 0:
        in_sec = np.abs(np.abs(phase) - 0.5) <= half_w
        flux = np.where(in_sec, flux - secondary_depth_ppm, flux)

    bls = BLSResult(
        period=period,
        period_err=0.0001,
        t0=t0,
        duration_hours=duration_hours,
        depth_ppm=0.5 * (odd_depth_ppm + even_depth_ppm),
        depth_err=20.0,
        snr=18.0,
        periodogram=[],
    )
    return time, flux, bls


def test_clean_planetary_transit_passes_physics_vetting():
    time, flux, bls = _synthetic_folded_curve(odd_depth_ppm=1000.0, even_depth_ppm=1000.0)
    cx = np.zeros_like(time)
    cy = np.zeros_like(time)
    checks, geom = vet_candidate(time, flux, bls, centr_x=cx, centr_y=cy)
    by_name = {c.name: c for c in checks}

    assert by_name["Odd / even transit depth"].status == "pass"
    assert by_name["Secondary eclipse test"].status == "pass"
    assert by_name["Transit morphology (U vs V)"].status == "pass"
    assert by_name["Epoch & period stability"].status == "pass"
    assert by_name["Detection SNR threshold"].status == "pass"
    assert by_name["Pixel centroid shift"].status == "pass"
    assert "U-profile" in geom.morphology


def test_odd_even_mismatch_triggers_fail():
    time, flux, bls = _synthetic_folded_curve(odd_depth_ppm=1000.0, even_depth_ppm=2500.0)
    checks, geom = vet_candidate(time, flux, bls)
    by_name = {c.name: c for c in checks}

    assert geom.oddEvenSigma > 3.0
    assert by_name["Odd / even transit depth"].status in ("fail", "warn")
    assert "mismatch" in by_name["Odd / even transit depth"].detail.lower() or "σ" in by_name["Odd / even transit depth"].detail


def test_secondary_eclipse_triggers_fail():
    time, flux, bls = _synthetic_folded_curve(
        odd_depth_ppm=1200.0, even_depth_ppm=1200.0, secondary_depth_ppm=1200.0
    )
    checks, _ = vet_candidate(time, flux, bls)
    by_name = {c.name: c for c in checks}
    assert by_name["Secondary eclipse test"].status in ("fail", "warn")


def test_missing_centroid_columns_returns_review_without_error():
    time, flux, bls = _synthetic_folded_curve()
    checks, _ = vet_candidate(time, flux, bls, centr_x=None, centr_y=None)
    by_name = {c.name: c for c in checks}
    assert by_name["Pixel centroid shift"].status == "review"
    assert "unavailable" in by_name["Pixel centroid shift"].detail.lower()


def test_planet_radius_and_habitable_zone_insolation_math():
    rp, rp_err = estimate_planet_radius_earth(10000.0, 1.0, depth_err_ppm=200.0)
    assert abs(rp - 10.907) < 0.15
    assert rp_err > 0.0

    hz = compute_insolation_and_hz(teff_k=5778, radius_solar=1.0, mass_solar=1.0, period_days=365.25)
    assert abs(hz["semiMajorAu"] - 1.0) < 0.02
    assert abs(hz["insolationEarth"] - 1.0) < 0.05
    assert hz["hzInnerAu"] < 1.0 < hz["hzOuterAu"]


def test_gaia_timeout_falls_back_cleanly(monkeypatch):
    def _boom(*args, **kwargs):
        raise TimeoutError("Gaia TAP timeout")

    import app.services.gaia_service as gaia_mod

    monkeypatch.setattr(gaia_mod, "_query_gaia_tap_sync", _boom)

    cached_gaia = GaiaDR3Info(
        sourceId="2132155017099178624",
        ruwe=1.02,
        parallaxMas=5.36,
        properMotionMasYr=42.8,
        crowding=0.99,
        status="verified",
        note="Cached Gaia DR3.",
    )
    cached_stellar = StellarContext(
        spectralType="G-type",
        teffK=5708,
        radiusSolar=1.06,
        massSolar=0.91,
        logG=4.34,
        metallicity=-0.15,
        distanceLy=608.0,
        magnitude=10.96,
        hzInnerAu=0.88,
        hzOuterAu=1.56,
        semiMajorAu=0.017,
    )
    g1, s1 = query_gaia_dr3(
        ra_deg=285.68,
        dec_deg=50.24,
        target_query="Kepler-10",
        cached_gaia=cached_gaia,
        cached_stellar=cached_stellar,
    )
    assert g1.sourceId == "2132155017099178624"
    assert s1.teffK == 5708

    g2, s2 = query_gaia_dr3(ra_deg=285.68, dec_deg=50.24, target_query="Unknown Star")
    assert g2.status == "review"
    assert s2.teffK > 0
