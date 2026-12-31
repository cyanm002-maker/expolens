"""Six automated astrophysical false-positive vetting checks."""

from __future__ import annotations

import numpy as np

from app.schemas.target import TransitGeometry, VettingCheck, VettingStatus

from .bls_service import BLSResult
from .preprocess import fold_phase


def _label_for(status: VettingStatus) -> str:
    return {
        "pass": "PASS",
        "review": "REVIEW",
        "warn": "WARN",
        "fail": "FAIL",
    }[status]


def vet_candidate(
    time: np.ndarray,
    flux_ppm: np.ndarray,
    bls: BLSResult,
    centr_x: np.ndarray | None = None,
    centr_y: np.ndarray | None = None,
) -> tuple[list[VettingCheck], TransitGeometry]:
    """Run all 6 physics vetting checks and summarize transit geometry."""
    t = np.asarray(time, dtype=np.float64)
    f = np.asarray(flux_ppm, dtype=np.float64)
    phase = fold_phase(t, period=max(bls.period, 1e-6), t0=bls.t0)
    dur_phase = max(0.004, (bls.duration_hours / 24.0) / max(bls.period, 1e-6))
    half_w = 0.5 * dur_phase

    in_tr = np.abs(phase) <= half_w
    sec_tr = np.abs(np.abs(phase) - 0.5) <= half_w
    oot = (np.abs(phase) > 1.5 * half_w) & (np.abs(np.abs(phase) - 0.5) > 1.5 * half_w)
    if np.sum(oot) < 5:
        oot = ~in_tr

    oot_med = float(np.median(f[oot])) if np.any(oot) else 0.0
    oot_mad = max(1.0, float(np.median(np.abs(f[oot] - oot_med))) * 1.4826) if np.any(oot) else 100.0

    # 1. Secondary eclipse test
    n_sec = int(np.sum(sec_tr))
    if n_sec >= 2:
        sec_depth = max(0.0, oot_med - float(np.median(f[sec_tr])))
        sec_sigma = sec_depth / (oot_mad / np.sqrt(float(n_sec)))
    else:
        sec_depth = 0.0
        sec_sigma = 0.0

    min_fail_sec_depth = max(30.0, 0.10 * max(bls.depth_ppm, 1.0))
    min_warn_sec_depth = max(20.0, 0.06 * max(bls.depth_ppm, 1.0))
    if sec_sigma >= 3.0 and sec_depth > min_fail_sec_depth:
        sec_status: VettingStatus = "fail"
        sec_detail = f"Significant secondary occultation ({sec_depth:.0f} ppm, {sec_sigma:.1f}σ) near φ = 0.50."
    elif sec_sigma >= 2.5 and sec_depth > min_warn_sec_depth:
        sec_status = "warn"
        sec_detail = f"Marginal dip ({sec_depth:.0f} ppm, {sec_sigma:.1f}σ) near φ = 0.50; check for EB."
    else:
        sec_status = "pass"
        sec_detail = f"No significant occultation detected at φ = 0.50 (σ = {sec_sigma:.1f})."

    # 2. Odd / even transit depth
    epoch = np.round((t - bls.t0) / max(bls.period, 1e-6)).astype(int)
    odd_mask = in_tr & ((epoch % 2) != 0)
    even_mask = in_tr & ((epoch % 2) == 0)
    n_odd = int(np.sum(odd_mask))
    n_even = int(np.sum(even_mask))

    if n_odd >= 2 and n_even >= 2:
        odd_vals = f[odd_mask]
        even_vals = f[even_mask]
        odd_depth = max(0.0, oot_med - float(np.median(odd_vals)))
        even_depth = max(0.0, oot_med - float(np.median(even_vals)))
        odd_mad = float(np.median(np.abs(odd_vals - np.median(odd_vals)))) * 1.4826
        even_mad = float(np.median(np.abs(even_vals - np.median(even_vals)))) * 1.4826
        err_odd = 1.2533 * max(oot_mad, odd_mad) / float(np.sqrt(float(n_odd)))
        err_even = 1.2533 * max(oot_mad, even_mad) / float(np.sqrt(float(n_even)))
        odd_even_sigma = abs(odd_depth - even_depth) / max(1e-6, float(np.hypot(err_odd, err_even)))
        if odd_even_sigma > 3.5:
            oe_status: VettingStatus = "fail"
            oe_detail = (
                f"Odd: {odd_depth:.0f} ppm vs Even: {even_depth:.0f} ppm "
                f"(Δ = {odd_even_sigma:.1f}σ mismatch)."
            )
        elif odd_even_sigma > 3.0:
            oe_status = "warn"
            oe_detail = (
                f"Odd: {odd_depth:.0f} ppm vs Even: {even_depth:.0f} ppm "
                f"(Δ = {odd_even_sigma:.1f}σ divergence)."
            )
        else:
            oe_status = "pass"
            oe_detail = (
                f"Odd: {odd_depth:.0f} ppm vs Even: {even_depth:.0f} ppm "
                f"(Δ = {odd_even_sigma:.1f}σ, consistent)."
            )
    else:
        odd_depth = bls.depth_ppm
        even_depth = bls.depth_ppm
        odd_even_sigma = 0.0
        oe_status = "review"
        oe_detail = "Insufficient alternating odd/even transits in baseline for comparison."

    # 3. Pixel centroid shift
    if centr_x is not None and centr_y is not None and len(centr_x) == len(t) and len(centr_y) == len(t):
        cx = np.asarray(centr_x, dtype=np.float64)
        cy = np.asarray(centr_y, dtype=np.float64)
        valid_c = np.isfinite(cx) & np.isfinite(cy)
        c_in = valid_c & in_tr
        c_out = valid_c & oot
        if int(np.sum(c_in)) >= 3 and int(np.sum(c_out)) >= 5:
            dx = float(np.median(cx[c_in]) - np.median(cx[c_out]))
            dy = float(np.median(cy[c_in]) - np.median(cy[c_out]))
            dr = float(np.hypot(dx, dy))
            sx = max(1e-4, float(np.median(np.abs(cx[c_out] - np.median(cx[c_out])))) * 1.4826)
            sy = max(1e-4, float(np.median(np.abs(cy[c_out] - np.median(cy[c_out])))) * 1.4826)
            err_r = float(np.hypot(sx, sy)) / np.sqrt(float(np.sum(c_in)))
            sig_r = dr / max(err_r, 1e-4)
            if dr > 0.35 and sig_r > 4.0:
                cent_status: VettingStatus = "warn"
                cent_detail = f"Centroid offset of {dr:.2f} px ({sig_r:.1f}σ) during transit suggests blend."
            elif dr > 0.15 and sig_r > 2.5:
                cent_status = "review"
                cent_detail = f"Minor {dr:.2f} px centroid offset ({sig_r:.1f}σ); verify nearby stars."
            else:
                cent_status = "pass"
                cent_detail = f"Centroid stationary within {dr:.2f} px across transits."
        else:
            cent_status = "review"
            cent_detail = "Centroid columns unavailable or sparse during transit window."
    else:
        cent_status = "review"
        cent_detail = "Centroid columns unavailable in cached light curve; aperture check recommended."

    # 4. Transit morphology (U vs V)
    core_mask = np.abs(phase) <= 0.35 * half_w
    wing_mask = (np.abs(phase) > 0.55 * half_w) & (np.abs(phase) <= 0.95 * half_w)
    if np.sum(core_mask) >= 2 and np.sum(wing_mask) >= 2:
        core_depth = max(1.0, oot_med - float(np.median(f[core_mask])))
        wing_depth = max(0.0, oot_med - float(np.median(f[wing_mask])))
        flat_ratio = min(1.2, wing_depth / core_depth)
    else:
        flat_ratio = 0.85

    impact_param = round(float(np.clip(1.0 - 0.8 * flat_ratio, 0.08, 0.95)), 2)
    a_over_rstar = round(float(max(2.0, bls.period / (np.pi * max(bls.duration_hours / 24.0, 1e-3)))), 2)

    if flat_ratio < 0.55 and bls.snr >= 7.1:
        morph_status: VettingStatus = "fail"
        morphology = "Grazing V-profile"
        morph_detail = f"V-shaped ingress/egress (flat-bottom ratio {flat_ratio:.2f}) indicates grazing binary."
    elif flat_ratio < 0.70:
        morph_status = "review"
        morphology = "Rounded U/V-profile"
        morph_detail = f"Slightly rounded transit bottom (ratio {flat_ratio:.2f}); check high impact parameter."
    else:
        morph_status = "pass"
        morphology = "Flat-bottomed U-profile"
        morph_detail = f"Flat-bottomed box shape (ratio {flat_ratio:.2f}) favors planetary transit over grazing EB."

    # 5. Epoch & period stability
    unique_epochs = np.unique(epoch[in_tr])
    epoch_depths: list[float] = []
    for ep in unique_epochs:
        ep_mask = in_tr & (epoch == ep)
        if np.sum(ep_mask) >= 2:
            epoch_depths.append(max(0.0, oot_med - float(np.median(f[ep_mask]))))

    if len(epoch_depths) < 2:
        stab_status: VettingStatus = "review"
        stab_detail = "Fewer than two full transits observed in window; additional sectors needed."
    else:
        rel_scatter = float(np.std(epoch_depths)) / max(float(np.mean(epoch_depths)), 1.0)
        if rel_scatter > 0.6 and bls.snr >= 7.1:
            stab_status = "review"
            stab_detail = f"Transit depths vary across {len(epoch_depths)} epochs (CV = {rel_scatter:.2f})."
        else:
            stab_status = "pass"
            stab_detail = f"{len(epoch_depths)} transit epochs stack coherently across baseline."

    # 6. Detection SNR threshold
    if bls.snr >= 7.1:
        snr_status: VettingStatus = "pass"
        snr_detail = f"BLS SNR = {bls.snr:.1f} clears vetting threshold (7.1)."
    elif bls.snr >= 5.0:
        snr_status = "review"
        snr_detail = f"BLS SNR = {bls.snr:.1f} is marginal (below 7.1 threshold)."
    else:
        snr_status = "fail"
        snr_detail = f"BLS SNR = {bls.snr:.1f} falls below detection threshold (7.1)."

    checks = [
        VettingCheck(name="Secondary eclipse test", detail=sec_detail, status=sec_status, label=_label_for(sec_status)),
        VettingCheck(name="Odd / even transit depth", detail=oe_detail, status=oe_status, label=_label_for(oe_status)),
        VettingCheck(name="Pixel centroid shift", detail=cent_detail, status=cent_status, label=_label_for(cent_status)),
        VettingCheck(name="Transit morphology (U vs V)", detail=morph_detail, status=morph_status, label=_label_for(morph_status)),
        VettingCheck(name="Epoch & period stability", detail=stab_detail, status=stab_status, label=_label_for(stab_status)),
        VettingCheck(name="Detection SNR threshold", detail=snr_detail, status=snr_status, label=_label_for(snr_status)),
    ]

    geom = TransitGeometry(
        impactParameter=impact_param,
        aOverRstar=a_over_rstar,
        morphology=morphology,
        oddDepthPpm=round(odd_depth, 1),
        evenDepthPpm=round(even_depth, 1),
        oddEvenSigma=round(odd_even_sigma, 2),
    )
    return checks, geom
