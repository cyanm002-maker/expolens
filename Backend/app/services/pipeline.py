"""End-to-end ExoLens analysis pipeline orchestrator."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Awaitable, Callable

from app.config import Settings
from app.db.base import AppStore
from app.schemas.analysis import AnalysisRequest
from app.schemas.common import PipelineStage
from app.schemas.target import TargetRecord

from .bls_service import run_bls
from .gaia_service import compute_insolation_and_hz, estimate_planet_radius_earth, query_gaia_dr3
from .mast_fetcher import fetch_light_curve
from .ml_adapter import MLClassifierAdapter
from .preprocess import build_global_local_views, preprocess_light_curve
from .target_resolver import resolve_target
from .vetting_service import vet_candidate

EmitFn = Callable[[PipelineStage, int, str, str | None, str | None], Awaitable[None]]


def save_periodogram_cache(cache_dir: Path, target_id: str, periodogram: list[dict[str, Any]]) -> Path:
    """Persist computed BLS periodogram points alongside cached light curves."""
    out = Path(cache_dir) / "views" / f"{target_id}_periodogram.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(periodogram), encoding="utf-8")
    tmp.replace(out)
    return out


def load_periodogram_cache(cache_dir: Path, target_id: str) -> list[dict[str, Any]] | None:
    """Load cached BLS periodogram points if present."""
    path = Path(cache_dir) / "views" / f"{target_id}_periodogram.json"
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, list) else None


class AnalysisPipeline:
    """Runs fetching -> detrending -> BLS search -> vetting/ML/Gaia -> target persistence."""

    def __init__(
        self,
        settings: Settings,
        store: AppStore,
        adapter: MLClassifierAdapter,
    ) -> None:
        self.settings = settings
        self.store = store
        self.adapter = adapter

    async def run(
        self,
        request: AnalysisRequest,
        emit: Callable[[Any], Awaitable[None]] | None = None,
        job_id: str = "sync",
    ) -> TargetRecord:
        """Execute all pipeline stages and return the persisted TargetRecord."""
        from app.workers.base import PipelineEvent

        async def _send(
            stage: PipelineStage,
            progress: int,
            message: str,
            target_id: str | None = None,
            error: str | None = None,
        ) -> None:
            if emit is not None:
                await emit(
                    PipelineEvent(
                        jobId=job_id,
                        stage=stage,
                        progress=progress,
                        message=message,
                        targetId=target_id,
                        error=error,
                        timestamp=datetime.now(timezone.utc).isoformat(),
                    )
                )

        resolved = resolve_target(request.query, mission=request.mission, quarter=request.quarter)

        await _send("fetching", 15, f"Fetching {resolved.mission} light curve for {resolved.name}...", resolved.id)
        fetched = await asyncio.to_thread(
            fetch_light_curve,
            resolved,
            self.settings.cache_dir,
            self.settings.max_sectors,
            self.settings.network_timeout_s,
        )

        await _send("detrending", 40, f"Detrending {len(fetched.time)} cadences ({fetched.source})...", resolved.id)
        prep = await asyncio.to_thread(
            preprocess_light_curve,
            fetched.time,
            fetched.flux,
            fetched.flux_err,
            fetched.centr_x,
            fetched.centr_y,
        )

        await _send("searching", 65, "Running Astropy Box Least Squares periodogram...", resolved.id)
        min_p = max(0.35, resolved.demo_spec.period * 0.5) if resolved.demo_spec else 0.5
        max_p = max(min_p + 1.0, resolved.demo_spec.period * 1.6) if resolved.demo_spec else 40.0
        bls = await asyncio.to_thread(
            run_bls, prep.time, prep.detrended_flux_ppm, min_p, max_p, prep.flux_err
        )

        await _send("classifying", 85, "Running physics vetting, Gaia DR3 cross-match, and scoring...", resolved.id)
        views = await asyncio.to_thread(
            build_global_local_views,
            prep.time,
            prep.detrended_flux_ppm,
            bls.period,
            bls.t0,
            bls.duration_hours,
        )
        checks, geom = await asyncio.to_thread(
            vet_candidate,
            prep.time,
            prep.detrended_flux_ppm,
            bls,
            prep.centr_x,
            prep.centr_y,
        )
        ml_res = await asyncio.to_thread(
            self.adapter.score,
            views["global_view"],
            views["local_view"],
            bls,
            checks,
            geom,
        )

        cached_gaia = resolved.demo_spec.gaia if resolved.demo_spec else None
        cached_stellar = resolved.demo_spec.stellar if resolved.demo_spec else None
        ra_val = fetched.ra_deg if fetched.ra_deg is not None else resolved.ra_deg
        dec_val = fetched.dec_deg if fetched.dec_deg is not None else resolved.dec_deg

        # Prefer cached Gaia metadata immediately for seeded demo stars to keep demo runs fast/deterministic
        if cached_gaia is not None and cached_stellar is not None:
            gaia_info, base_stellar = cached_gaia, cached_stellar
        else:
            gaia_info, base_stellar = await asyncio.to_thread(
                query_gaia_dr3,
                ra_val,
                dec_val,
                resolved.name,
                cached_gaia,
                cached_stellar,
                self.settings.network_timeout_s,
            )

        rp, rp_err = estimate_planet_radius_earth(bls.depth_ppm, base_stellar.radiusSolar, bls.depth_err)
        hz = compute_insolation_and_hz(
            teff_k=base_stellar.teffK,
            radius_solar=base_stellar.radiusSolar,
            mass_solar=base_stellar.massSolar,
            period_days=bls.period,
        )
        stellar = base_stellar.model_copy(
            update={
                "semiMajorAu": hz["semiMajorAu"],
                "insolationEarth": hz["insolationEarth"],
                "hzInnerAu": hz["hzInnerAu"],
                "hzOuterAu": hz["hzOuterAu"],
            }
        )

        coords = resolved.coords
        if coords == "RA — · DEC —" and ra_val is not None and dec_val is not None:
            coords = f"RA {ra_val:.4f}° · DEC {dec_val:+.4f}°"

        record = TargetRecord(
            id=resolved.id,
            name=resolved.name,
            catalogId=resolved.catalog_id,
            mission=resolved.mission,
            quarter=resolved.quarter,
            quarterShort=resolved.quarter_short,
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
            coords=coords,
            seed=resolved.seed,
            summary=resolved.summary,
            modelSource=ml_res.model_source,
            transitGeometry=geom,
            gaiaDr3=gaia_info,
            flares=resolved.demo_spec.flares if resolved.demo_spec else [],
            stellar=stellar,
            vetting=checks,
            gradcam=ml_res.gradcam,
        )

        await self.store.upsert_target(record)
        save_periodogram_cache(self.settings.cache_dir, fetched.cache_key, bls.periodogram)
        if fetched.cache_key != record.id:
            save_periodogram_cache(self.settings.cache_dir, record.id, bls.periodogram)
        await _send("done", 100, f"Candidate analysis complete for {record.name}.", record.id)
        return record
