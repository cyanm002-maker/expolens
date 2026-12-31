"""Target catalog, light-curve re-folding, diagnostics, and dossier endpoints."""

from __future__ import annotations

import asyncio
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.schemas.analysis import (
    ContinuousPoint,
    LightCurveResponse,
    OddEvenPoint,
    PeriodogramPoint,
)
from app.schemas.target import TargetRecord, TargetSummary
from app.services.bls_service import fold_for_ui, run_bls
from app.services.dossier_service import compile_dossier
from app.services.mast_fetcher import TargetFetchError, cache_key_for, fetch_light_curve, load_curve_cache
from app.services.pipeline import load_periodogram_cache, save_periodogram_cache
from app.services.preprocess import PreprocessedCurve, preprocess_light_curve
from app.services.target_resolver import resolve_target

router = APIRouter(prefix="/targets", tags=["targets"])


async def _get_target_or_404(request: Request, target_id: str) -> TargetRecord:
    store = request.app.state.store
    target = await store.get_target(target_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Target '{target_id}' not found.")
    return target


async def _load_preprocessed_curve(
    request: Request,
    target: TargetRecord,
    mission: str | None = None,
    quarter: str | None = None,
) -> PreprocessedCurve:
    settings = request.app.state.settings
    resolved = resolve_target(target.name, mission=mission or target.mission, quarter=quarter or target.quarter)
    key = cache_key_for(resolved)
    fallbacks = [target.id] if (mission is None and quarter is None) else []
    fetched = await asyncio.to_thread(load_curve_cache, settings.cache_dir, key, fallbacks)
    if fetched is None:
        try:
            fetched = await asyncio.to_thread(
                fetch_light_curve,
                resolved,
                settings.cache_dir,
                settings.max_sectors,
                settings.network_timeout_s,
            )
        except TargetFetchError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    try:
        return await asyncio.to_thread(
            preprocess_light_curve,
            fetched.time,
            fetched.flux,
            fetched.flux_err,
            fetched.centr_x,
            fetched.centr_y,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("", response_model=list[TargetSummary])
async def list_targets(
    request: Request,
    q: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    mission: str | None = Query(default=None),
) -> list[TargetSummary]:
    """List and filter pre-cached and analyzed exoplanet candidates."""
    store = request.app.state.store
    records = await store.list_targets(q=q, status=status_filter, mission=mission)
    return [TargetSummary.model_validate(r.model_dump()) for r in records]


@router.get("/{target_id}", response_model=TargetRecord)
async def get_target(target_id: str, request: Request) -> TargetRecord:
    """Return full candidate telemetry, Gaia DR3, stellar context, and vetting checks."""
    return await _get_target_or_404(request, target_id)


@router.get("/{target_id}/light-curve", response_model=LightCurveResponse)
async def get_light_curve(
    target_id: str,
    request: Request,
    period: float | None = Query(default=None, gt=0.05),
    mission: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
) -> LightCurveResponse:
    """Phase-fold the cached light curve on the requested trial period."""
    target = await _get_target_or_404(request, target_id)
    prep = await _load_preprocessed_curve(request, target, mission=mission, quarter=quarter)
    fold_period = float(period) if period is not None else float(target.period)
    folded = await asyncio.to_thread(
        fold_for_ui,
        prep.time,
        prep.detrended_flux_ppm,
        fold_period,
        target.t0,
        target.durationHours,
        prep.raw_flux,
    )
    smear = min(1.0, round(abs(fold_period - target.period) / max(target.period, 1e-6) * 10.0, 3))
    return LightCurveResponse(cadences=folded["cadences"], bins=folded["bins"], smearFactor=smear)


@router.get("/{target_id}/periodogram", response_model=list[PeriodogramPoint])
async def get_periodogram(
    target_id: str,
    request: Request,
    mission: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
) -> list[PeriodogramPoint]:
    """Return cached or freshly computed Astropy BLS periodogram points."""
    target = await _get_target_or_404(request, target_id)
    settings = request.app.state.settings
    resolved = resolve_target(target.name, mission=mission or target.mission, quarter=quarter or target.quarter)
    pg_key = cache_key_for(resolved) if (mission is not None or quarter is not None) else target.id
    cached = load_periodogram_cache(settings.cache_dir, pg_key)
    if cached:
        return [PeriodogramPoint.model_validate(pt) for pt in cached]

    prep = await _load_preprocessed_curve(request, target, mission=mission, quarter=quarter)
    min_p = max(0.35, target.period * 0.5)
    max_p = max(min_p + 1.0, target.period * 1.6)
    bls = await asyncio.to_thread(
        run_bls, prep.time, prep.detrended_flux_ppm, min_p, max_p, prep.flux_err
    )
    save_periodogram_cache(settings.cache_dir, pg_key, bls.periodogram)
    return [PeriodogramPoint.model_validate(pt) for pt in bls.periodogram]


@router.get("/{target_id}/odd-even", response_model=list[OddEvenPoint])
async def get_odd_even(
    target_id: str,
    request: Request,
    mission: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
) -> list[OddEvenPoint]:
    """Return odd vs even transit comparison bins around phase 0."""
    target = await _get_target_or_404(request, target_id)
    prep = await _load_preprocessed_curve(request, target, mission=mission, quarter=quarter)
    folded = await asyncio.to_thread(
        fold_for_ui,
        prep.time,
        prep.detrended_flux_ppm,
        target.period,
        target.t0,
        target.durationHours,
        prep.raw_flux,
    )
    return [OddEvenPoint.model_validate(pt) for pt in folded["oddEven"]]


@router.get("/{target_id}/continuous", response_model=list[ContinuousPoint])
async def get_continuous(
    target_id: str,
    request: Request,
    mission: str | None = Query(default=None),
    quarter: str | None = Query(default=None),
) -> list[ContinuousPoint]:
    """Return raw vs detrended continuous time-series samples."""
    target = await _get_target_or_404(request, target_id)
    prep = await _load_preprocessed_curve(request, target, mission=mission, quarter=quarter)
    folded = await asyncio.to_thread(
        fold_for_ui,
        prep.time,
        prep.detrended_flux_ppm,
        target.period,
        target.t0,
        target.durationHours,
        prep.raw_flux,
    )
    return [ContinuousPoint.model_validate(pt) for pt in folded["continuous"]]


@router.get("/{target_id}/dossier")
async def export_dossier(
    target_id: str,
    request: Request,
    fmt: Literal["pdf", "html", "json"] = Query(default="pdf", alias="format"),
    trial_period: float | None = Query(default=None, gt=0.05),
) -> Response:
    """Compile and download candidate vetting dossier in PDF (with HTML fallback), HTML, or JSON."""
    target = await _get_target_or_404(request, target_id)
    folded_bins = None
    try:
        prep = await _load_preprocessed_curve(request, target)
        folded = await asyncio.to_thread(
            fold_for_ui,
            prep.time,
            prep.detrended_flux_ppm,
            trial_period or target.period,
            target.t0,
            target.durationHours,
            prep.raw_flux,
        )
        folded_bins = folded["bins"]
    except HTTPException:
        folded_bins = None

    dossier = await asyncio.to_thread(
        compile_dossier,
        target,
        fmt,
        trial_period,
        folded_bins,
    )
    headers = {"Content-Disposition": f'attachment; filename="{dossier.filename}"'}
    if dossier.fallback_used:
        headers["X-Dossier-Fallback"] = "html"
    return Response(content=dossier.content, media_type=dossier.media_type, headers=headers)
