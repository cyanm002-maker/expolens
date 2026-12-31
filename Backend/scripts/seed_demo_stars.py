"""Seed 15 pre-cached demo targets (candidates + eclipsing binaries) into disk cache and store."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
import sys

import numpy as np

_BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(_BACKEND_ROOT))

from app.config import get_settings
from app.db.base import AppStore, create_store
from app.schemas.target import TargetRecord
from app.services.bls_service import run_bls
from app.services.gaia_service import compute_insolation_and_hz, estimate_planet_radius_earth
from app.services.mast_fetcher import cache_key_for, save_curve_cache
from app.services.ml_adapter import MLClassifierAdapter
from app.services.preprocess import build_global_local_views, fold_phase, preprocess_light_curve
from app.services.target_resolver import DEMO_TARGET_SPECS, DemoTargetSpec, resolve_target
from app.services.vetting_service import vet_candidate


def _synthesize_demo_arrays(
    spec: DemoTargetSpec,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(spec.seed)
    span_days = max(27.0, min(55.0, spec.period * 4.5))
    n_points = 720
    time = np.linspace(0.0, span_days, n_points)

    # Smooth stellar rotation/systematics baseline
    trend = 1.0 + 0.00025 * np.sin(2.0 * np.pi * time / 7.3) + 0.00015 * np.cos(2.0 * np.pi * time / 11.1)
    noise_ppm = 45.0 if spec.depth_ppm < 400 else 95.0
    noise = rng.normal(0.0, noise_ppm * 1e-6, size=n_points)
    flux = trend + noise

    phase = fold_phase(time, period=spec.period, t0=spec.t0)
    dur_phase = max(0.008, (spec.duration_hours / 24.0) / spec.period)
    half_w = 0.5 * dur_phase
    epoch = np.round((time - spec.t0) / spec.period).astype(int)

    in_tr = np.abs(phase) <= half_w
    if spec.is_eb:
        # V-shaped primary transit with odd/even asymmetry
        shape = np.clip(1.0 - np.abs(phase[in_tr]) / half_w, 0.0, 1.0)
        odd_mask = (epoch[in_tr] % 2) != 0
        depths = np.where(odd_mask, spec.odd_depth_ppm * 1e-6, spec.even_depth_ppm * 1e-6)
        flux[in_tr] -= depths * shape

        sec_tr = np.abs(np.abs(phase) - 0.5) <= half_w
        sec_shape = np.clip(1.0 - np.abs(np.abs(phase[sec_tr]) - 0.5) / half_w, 0.0, 1.0)
        flux[sec_tr] -= (spec.secondary_depth_ppm * 1e-6) * sec_shape
    else:
        # Flat-bottomed U-shaped planetary box transit
        box = np.clip((half_w - np.abs(phase[in_tr])) / (0.15 * half_w), 0.0, 1.0)
        flux[in_tr] -= (spec.depth_ppm * 1e-6) * box

    flux_err = np.full(n_points, noise_ppm * 1e-6, dtype=np.float64)
    centr_x = rng.normal(0.0, 0.02, size=n_points)
    centr_y = rng.normal(0.0, 0.02, size=n_points)
    centr_x[in_tr] += spec.centroid_offset_px
    return time, flux, flux_err, centr_x, centr_y


def _build_demo_record(
    spec: DemoTargetSpec,
    cache_dir: Path,
    adapter: MLClassifierAdapter,
) -> TargetRecord:
    resolved = resolve_target(spec.id)
    time, flux, flux_err, centr_x, centr_y = _synthesize_demo_arrays(spec)

    key = cache_key_for(resolved)
    save_curve_cache(
        cache_dir=cache_dir,
        cache_key=key,
        time=time,
        flux=flux,
        flux_err=flux_err,
        centr_x=centr_x,
        centr_y=centr_y,
        ra_deg=spec.ra_deg,
        dec_deg=spec.dec_deg,
        mission=spec.mission,
        quarter=spec.quarter,
        quarter_short=spec.quarter_short,
        also_alias_key=spec.id,
    )

    prep = preprocess_light_curve(time, flux, flux_err=flux_err, centr_x=centr_x, centr_y=centr_y)
    min_p = max(0.4, spec.period * 0.5)
    max_p = max(min_p + 1.0, spec.period * 1.6)
    bls = run_bls(prep.time, prep.detrended_flux_ppm, min_period=min_p, max_period=max_p, flux_err_ppm=prep.flux_err)
    views = build_global_local_views(
        prep.time,
        prep.detrended_flux_ppm,
        period=bls.period,
        t0=bls.t0,
        duration_hours=bls.duration_hours,
    )
    checks, geom = vet_candidate(
        prep.time,
        prep.detrended_flux_ppm,
        bls,
        centr_x=prep.centr_x,
        centr_y=prep.centr_y,
    )
    ml_res = adapter.score(views["global_view"], views["local_view"], bls, checks, geom)

    rp, rp_err = estimate_planet_radius_earth(bls.depth_ppm, spec.stellar.radiusSolar, bls.depth_err)
    hz = compute_insolation_and_hz(
        teff_k=spec.stellar.teffK,
        radius_solar=spec.stellar.radiusSolar,
        mass_solar=spec.stellar.massSolar,
        period_days=bls.period,
    )
    stellar = spec.stellar.model_copy(
        update={
            "semiMajorAu": hz["semiMajorAu"],
            "insolationEarth": hz["insolationEarth"],
            "hzInnerAu": hz["hzInnerAu"],
            "hzOuterAu": hz["hzOuterAu"],
        }
    )

    return TargetRecord(
        id=spec.id,
        name=spec.name,
        catalogId=spec.catalog_id,
        mission=spec.mission,
        quarter=spec.quarter,
        quarterShort=spec.quarter_short,
        status=ml_res.status,
        statusLabel=ml_res.status_label,
        classification=ml_res.classification,
        confidence=ml_res.confidence,
        ebProb=ml_res.eb_prob,
        otherProb=ml_res.other_prob,
        period=bls.period,
        periodErr=bls.period_err,
        depthPpm=bls.depth_ppm,
        depthErr=bls.depth_err,
        durationHours=bls.duration_hours,
        durationErr=round(max(0.05, bls.duration_hours * 0.06), 2),
        radiusEarth=rp,
        radiusErr=rp_err,
        eqTempK=hz["eqTempK"],
        eqTempErr=max(15, int(round(hz["eqTempK"] * 0.05))),
        t0=bls.t0,
        snr=bls.snr,
        coords=spec.coords,
        seed=spec.seed,
        summary=spec.summary,
        modelSource=ml_res.model_source,
        transitGeometry=geom,
        gaiaDr3=spec.gaia,
        flares=spec.flares,
        stellar=stellar,
        vetting=checks,
        gradcam=ml_res.gradcam,
    )


async def seed_demo_dataset(
    cache_dir: Path,
    store: AppStore,
    adapter: MLClassifierAdapter | None = None,
) -> list[TargetRecord]:
    """Generate and persist 15 pre-cached demo stars if not already seeded."""
    ml_adapter = adapter or MLClassifierAdapter()
    records: list[TargetRecord] = []
    for spec in DEMO_TARGET_SPECS:
        record = _build_demo_record(spec, cache_dir=cache_dir, adapter=ml_adapter)
        await store.upsert_target(record)
        records.append(record)

    manifest_path = Path(cache_dir) / "demo_targets.json"
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(
        json.dumps([r.model_dump() for r in records], indent=2),
        encoding="utf-8",
    )
    return records


async def _main() -> None:
    settings = get_settings()
    store = create_store(settings)
    adapter = MLClassifierAdapter(settings.ml_checkpoint_path, settings.ml_config_path)
    try:
        records = await seed_demo_dataset(settings.cache_dir, store, adapter=adapter)
        print(f"Seeded {len(records)} pre-cached ExoLens demo targets into {settings.cache_dir}.")
    finally:
        await store.close()


if __name__ == "__main__":
    asyncio.run(_main())
