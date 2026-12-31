# ExoLens Backend Design

**Date:** 2026-12-31
**Status:** Draft (pending review & approval)
**Scope:** `Backend/` FastAPI application, astrophysics pipeline, physics vetting, Gaia DR3 cross-match, dossier compiler, pre-cached demo dataset, and ML integration adapter.
**Out of Scope:** ML model training/research (`ML/` owned by teammates) and LLM Copilot chat agent (deferred; frontend keeps local `buildCopilotReply` stub).

---

## 1. Intent & Why

Astronomers use Box Least Squares (BLS) to detect periodic transit dips in NASA TESS and Kepler light curves, but BLS returns many false positives (eclipsing binaries, starspots, blended backgrounds, and instrument systematics). ExoLens automates that triage in a fast, transparent web workbench that prioritizes signals and explains **why** each candidate passes or fails physics checks.

ExoLens surfaces **candidates** and false-positive classifications—never confirmed planets or discoveries.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Provide a FastAPI + Pydantic v2 backend in `Backend/` compatible with `Frontend/` (`Analysis.tsx`, `Portal.tsx`, `Auth.tsx`, and `docs/Frontend.md` contracts; `Frontend/` files themselves are left untouched in this build, and `Catalog.tsx` continues using static `catalog.ts` unless wired later).
- Run an end-to-end target pipeline: MAST light-curve fetch (with disk cache) → sector/quarter stitching, NaN removal, detrending, sigma-clipping, normalization → Astropy BLS search → global/local phase-folded views & periodogram → ML scoring via `ML/` checkpoint (with graceful fallback when no checkpoint exists) → 6 physics vetting checks → $R_p = R_\star \sqrt{\text{depth}}$ & Gaia DR3 cross-match + habitable-zone insolation → downloadable dossier (HTML/PDF/JSON).
- Stream live job stages (`fetching → detrending → searching → classifying → done` / `error`) to the UI via Server-Sent Events (SSE) and WebSockets.
- Ship **15 pre-cached demo stars** (including known transiting planet hosts like Kepler-10, TOI-700, TRAPPIST-1 and eclipsing binaries) so the full pipeline and UI work offline or if MAST/Gaia queries are slow.
- Run out of the box on Windows without Docker (`uvicorn` single-command startup) while supporting **MongoDB (Motor)** and **ARQ + Redis** when configured.

### Non-Goals
- Training or tuning neural networks (handled by teammates in `ML/`).
- Building the LLM tool-calling Copilot backend (explicitly deferred).
- Flare detection ML pipeline (explicitly a post-MVP stretch goal; backend may return empty or cached flare metadata if present in demo records without building flare inference).
- Gaia DR4 integration (Gaia DR3 is used; DR4 is noted in dossiers/docs only as a future upgrade).

### Anti-Goals
- Never label any target `"confirmed discovery"` or `"confirmed planet"` in `classification`, `statusLabel`, or dossier prose (`classification` uses `"Planet candidate"`, `"Likely false positive"`, or `"Eclipsing binary"`; `statusLabel` uses `"HIGH-PRIORITY CANDIDATE"`, `"NEEDS REVIEW"`, or `"LIKELY FALSE POSITIVE"`). *Note (builder call):* the internal UI tone enum `status` retains `"confirmed" | "review" | "warn"` strictly for badge color compatibility with `AnalysisControls.tsx` and `ML/src/predict.py`.
- Never use catalog disposition flags or `koi_score` as ML input features.
- Never let slow MAST/Gaia network calls block FastAPI event loops or crash demo workflows when offline.
- Never invent physical parameters when data is unavailable; compute from light curves/Gaia or explicitly mark fallback/cached provenance.

---

## 3. Codebase Context & Constraints

- **Existing `Frontend/`:** React 19 + TypeScript + Tailwind + Webpack 5 (`Frontend/webpack.config.js` devServer on port `3000`, currently no `/api` proxy configured yet). `Frontend/src/data/targets.js` defines the richer runtime target schema used by `Analysis.tsx` and `Portal.tsx` (`transitGeometry`, `gaiaDr3`, `oddEvenTransits`, `continuousLightCurve`, `vetting`, `stellar`, `periodogram`, `lightCurve`).
- **Existing `ML/`:** `ML/src/predict.py` defines `ExoplanetPredictor.predict_lightcurve()` and imports `src.data.preprocess.create_global_local_views` (currently missing from `ML/src/data/` while teammates finish ML) and `src.models.cnn_transformer.build_model`. No `.pt` checkpoint exists in `ML/artifacts/checkpoints/` yet.
- **Local Environment:** Windows, Python 3.13.5, `docker` not installed. `fastapi`, `uvicorn`, `pydantic`, `torch`, `redis`, `celery`, `Jinja2`, `pytest` are installed; `motor`, `lightkurve`, `astropy`, `astroquery`, `arq`, `weasyprint`, `httpx` will be added to `Backend/requirements.txt` (with graceful degradation for `weasyprint` if native GTK/Pango libraries are absent on Windows).

---

## 4. Approaches Considered

1. **Approach A (Selected): Modular FastAPI + Pluggable Store/Queue with Local-Dev Fallback**
   - Uses `Store` (Motor/MongoDB when `MONGODB_URI` is set, local JSON/disk repository otherwise) and `JobRunner` (ARQ + Redis when `REDIS_URL` is set, in-process `asyncio` worker + SSE/WS broker otherwise).
   - **Trade-off:** Adds two lightweight adapter protocols (~2 modules), in exchange for zero-daemon local development/testing on Windows while keeping full Motor + Redis/ARQ production support.
2. **Approach B: Strict MongoDB + Celery/Redis Stack Only**
   - Requires running MongoDB and Redis servers before booting the API or running tests. Rejected because Docker is unavailable and manual daemon setup blocks quick local dev and demos.
3. **Approach C: Pure Local Monolith (Disk/SQLite only)**
   - Drops Motor and Redis/ARQ entirely. Rejected because it diverges from the required Motor + Redis architecture.

---

## 5. Architecture & Directory Layout

```text
Backend/
├── Readme.md
├── requirements.txt
├── .env.example
├── app/
│   ├── __init__.py
│   ├── main.py                  # FastAPI app, CORS, lifespan (store/queue/seed init), /docs
│   ├── config.py                # Pydantic Settings (MONGODB_URI, REDIS_URL, CACHE_DIR, ML_CHECKPOINT, CORS)
│   ├── schemas/
│   │   ├── common.py            # ErrorResponse, HealthResponse, JobStatus, PipelineStage
│   │   ├── target.py            # TargetRecord, TargetSummary, StellarContext, TransitGeometry, GaiaDR3Info, VettingCheck
│   │   ├── analysis.py          # AnalysisRequest, AnalysisJobResponse, LightCurveResponse, PeriodogramPoint, OddEvenPoint, ContinuousPoint
│   │   └── auth.py              # SignupRequest, LoginRequest, AuthResponse, UserProfile
│   ├── db/
│   │   ├── base.py              # TargetStore / JobStore / UserStore protocols
│   │   ├── mongo.py             # Motor async implementation (targets, jobs, users collections)
│   │   └── local.py             # Thread-safe atomic JSON/disk implementation under data/cache/store/
│   ├── workers/
│   │   ├── base.py              # JobRunner protocol + in-memory/Redis SSE & WS event pub-sub
│   │   ├── local_runner.py      # In-process asyncio background task runner (default when REDIS_URL unset)
│   │   └── arq_worker.py        # ARQ + Redis worker entrypoint & Redis pub-sub bridge (when REDIS_URL set)
│   ├── services/
│   │   ├── target_resolver.py   # Normalize TIC/KIC/Kepler/TOI names; query MAST/Exoplanet Archive metadata
│   │   ├── mast_fetcher.py      # Lightkurve search/download + disk cache (.fits / .npz) + demo star fallback
│   │   ├── preprocess.py        # Stitch sectors/quarters, NaN strip, Savitzky-Golay detrend, sigma-clip, global(2001)/local(201) phase-fold
│   │   ├── bls_service.py       # Astropy BoxLeastSquares periodogram + peak period/t0/duration/depth/SNR
│   │   ├── vetting_service.py   # 6 physics checks (odd/even, secondary eclipse, centroid shift, U/V morphology, epoch stability, SNR) + Rp calculation
│   │   ├── gaia_service.py      # Astroquery Gaia DR3 cone search (Teff, R*, distance, RUWE, crowding) + HZ insolation flux
│   │   ├── ml_adapter.py        # Calls ML/src/predict.py ExoplanetPredictor if checkpoint exists; deterministic physics-heuristic fallback otherwise
│   │   ├── dossier_service.py   # Jinja2 HTML dossier + WeasyPrint PDF (with HTML fallback if GTK missing) + JSON export
│   │   └── pipeline.py          # Orchestrates stages fetching -> detrending -> searching -> classifying -> done
│   ├── api/
│   │   ├── router.py            # Aggregates /api routes
│   │   ├── health.py            # GET /api/health
│   │   ├── auth.py              # POST /api/auth/signup, /login, /logout, GET /api/auth/me (HMAC/JWT + PBKDF2)
│   │   ├── targets.py           # GET /api/targets, /api/targets/{id}, light-curve, periodogram, odd-even, continuous, dossier
│   │   └── analysis.py          # POST /api/analysis/run, GET /api/analysis/jobs/{job_id}, SSE & WS /api/analysis/jobs/{job_id}/stream
│   └── templates/
│       └── dossier.html.j2      # Publication-style candidate vetting dossier template
├── scripts/
│   └── seed_demo_stars.py       # Builds/verifies 15 pre-cached demo star records + synthetic/cached light curves
└── tests/
    ├── conftest.py
    ├── test_preprocess_bls.py
    ├── test_vetting_gaia.py
    ├── test_ml_adapter.py
    ├── test_dossier.py
    └── test_api_endpoints.py
```

Cache and seed artifacts live in `data/cache/` (`data/cache/fits/`, `data/cache/views/`, `data/cache/demo_targets.json`, `data/cache/store/`) so both `Backend/` and `ML/` can share cached light curves cleanly.

---

## 6. Data Flow & Pipeline Stages

When a user submits a target query (e.g., `TIC 150428135`, `KIC 11904151`, `Kepler-10`, `TOI-700`) via `POST /api/analysis/run`:

1. **Resolve & Enqueue (`202 Accepted` or fast sync option):**
   - `POST /api/analysis/run` creates a `job_id`, returns `{ jobId, status: "queued", targetId, streamUrl, wsUrl }` immediately (or optionally `?sync=true` for simple scripted testing).
   - Clients subscribe to `GET /api/analysis/jobs/{job_id}/stream` (SSE) or `WS /api/analysis/jobs/{job_id}/ws` to receive stage updates matching `PipelineTelemetry.tsx`:
     `fetching` → `detrending` → `searching` → `classifying` → `done` (or `error`).

2. **Stage 1 — `fetching` (`mast_fetcher.py`):**
   - *Builder call (quarter/sector & target identity):* Cache keys are scoped by `(target_slug, mission, quarter_short)` when a specific `quarter`/`sector` (e.g., `"Quarter 3"`, `"Sector 14"`) is requested, filtering `lightkurve.search_lightcurve(...)` to that quarter/sector number; when `quarter` is omitted or `"All"`, fetch and stitch up to `MAX_SECTORS` (default 4) under `{target_slug}_{mission}_all`. Live `POST /api/analysis/run` queries normalize to star-level slugs (e.g., `tic-150428135` or `kepler-10`) and run dominant-peak BLS on the fetched light curve (pre-seeded demo targets keep their existing `targets.js` slugs so UI selection works immediately).
   - Check local disk cache (`data/cache/views/{cache_key}.npz` or `.fits`) first.
   - If not cached and target is one of the 15 pre-seeded demo stars, load pre-cached light curve + metadata immediately.
   - Otherwise query MAST via `lightkurve.search_lightcurve(target, mission=...)`, download, stitch if multi-sector, and persist raw arrays + aperture/centroid columns (if present) to disk.

3. **Stage 2 — `detrending` (`preprocess.py`):**
   - Remove NaNs/bad quality cadences, stitch sectors/quarters normalized by median, detrend with Savitzky-Golay (`window_length=101, polyorder=2` fallback-safe for short arrays), high-sigma clip outliers (`sigma_clip_high=3.0`, keeping dips intact with `sigma_clip_low=None`), and convert to relative flux in `ppm`.
   - Produce continuous light-curve series (`time`, `raw`, `detrended`) for the UI.

4. **Stage 3 — `searching` (`bls_service.py`):**
   - Run `astropy.timeseries.BoxLeastSquares` over configured period grid (`0.5`–`100` days default, or narrowed around known period when re-folding).
   - Extract best `period`, `t0` (epoch), `durationHours`, `depthPpm`, `snr`, and normalized `periodogram` (`[{ period, power, isPeak }]`).
   - Phase-fold on `(period, t0)` into:
     - ML-ready arrays: `global_view` (`2001` bins) and `local_view` (`201` bins, `±4 * duration`).
     - UI-ready arrays: downsampled `cadences` (`phase ∈ [-0.5, 0.5]`, `flux` in `ppm`) and `bins`, plus odd/even transit comparison arrays (`odd`, `even` flux across `phase ∈ [-0.22, +0.22]`).

5. **Stage 4 — `classifying` (`ml_adapter.py` + `vetting_service.py` + `gaia_service.py`):**
   - **ML scoring (*builder call*):** `ML/src/data/preprocess.py` is currently absent while teammates finish `ML/`. `ml_adapter.py` first attempts to import and run `ExoplanetPredictor` from `ML/src/predict.py` (in case teammates add `ML/src/data/preprocess.py` later). If that import fails or if loading via `build_model` (`ML/src/models/cnn_transformer.py`) directly is needed, it passes `Backend/app/services/preprocess.py` tensors shaped to `ML/configs/config.yaml` (`global_bins=2001`, `local_bins=201`, `in_channels=1`, `aux_features=0`, Savitzky-Golay detrend + median/MAD robust normalization). If no `.pt` checkpoint exists under `ML/artifacts/checkpoints/`, it runs a deterministic physics-informed heuristic scorer tagged `modelSource: "heuristic_fallback"` so the pipeline stays runnable.
   - **Physics vetting (6 checks):**
     1. *Odd / even transit depth*: Split transits into odd and even indices, compute mean depths & combined uncertainty $\sigma_{\Delta}$. Pass if $\Delta \le 3\sigma$, warn/fail if $> 3\sigma$.
     2. *Secondary eclipse test*: Measure binned flux around phase $\phi = 0.5 \pm w$. Pass if $|\text{SNR}_{\text{sec}}| < 2.5$, warn/fail if significant secondary dip suggests an eclipsing binary.
     3. *Pixel centroid shift*: Compare in-transit vs out-of-transit `mom_centr1/2` (Kepler) or `pos_corr1/2` (TESS) offset when available; report `review` with explicit note if centroid columns are unavailable in cached light curve.
     4. *Transit morphology (U vs V)*: Compare flat-bottom ratio (box fit vs trapezoid/V-shape ingress-to-duration ratio) to flag grazing eclipsing binaries.
     5. *Epoch & period stability*: Check individual transit timing/SNR consistency across quarters/sectors.
     6. *Detection SNR threshold*: Require BLS `SNR >= 7.1`.
   - **Stellar & Gaia DR3 + Habitable Zone (`gaia_service.py`):**
     - Query Gaia DR3 via `astroquery.gaia.Gaia` (or cached Gaia metadata for demo targets) for `sourceId`, `teffK`, `radiusSolar`, `parallaxMas`, `distanceLy`, `ruwe`, `properMotionMasYr`, and nearby bright sources (`crowding`). Flag `ruwe > 1.4` as potential unresolved binary astrometric noise.
     - Compute planet radius $R_p = R_\star \sqrt{\text{depth}}$ (in $R_\oplus$), semi-major axis $a$ (from Kepler's 3rd law using BLS `period` and $M_\star$), equilibrium temperature $T_{\text{eq}}$, stellar insolation $S/S_\oplus = (R_\star / R_\odot)^2 (T_{\text{eff}} / 5778)^4 / a_{\text{AU}}^2$, and conservative HZ bounds (`hzInnerAu`, `hzOuterAu`).
   - Persist completed `TargetRecord` in `TargetStore` and emit `done` event.

---

## 7. API Contracts

All error responses use `{ "error": "<human-readable message>", "detail": ... }` with HTTP `400`, `401`, `404`, `422`, or `500` (so `Frontend` `.auth-alert` and UI error handlers work directly).

### Core Endpoints
| Method & Path | Purpose | Notes |
| --- | --- | --- |
| `GET /api/health` | Liveness + backend mode (`store: mongo\|local`, `queue: arq\|local`, `mlModelLoaded: bool`, `weasyprintPdfAvailable: bool`) | Helpful for judges & startup verification |
| `GET /api/targets` | List/filter targets (`?q=&status=&mission=`) | Returns pre-cached + analyzed targets sorted by recent/confidence |
| `GET /api/targets/{id}` | Full `TargetRecord` | Matches `Frontend/src/data/targets.js` + `docs/Frontend.md` (`transitGeometry`, `gaiaDr3`, `stellar`, `vetting`, `modelSource`) |
| `POST /api/analysis/run` | Start target pipeline `{ query, mission?, quarter?, sync? }` | Returns `202` with `jobId` (or full result if `sync=true`) |
| `GET /api/analysis/jobs/{job_id}` | Poll job status + result | Includes `stage`, `progress`, `targetId`, `error` |
| `GET /api/analysis/jobs/{job_id}/stream` | SSE live stage stream | Emits `fetching`, `detrending`, `searching`, `classifying`, `done`, `error` |
| `WS /api/analysis/jobs/{job_id}/ws` | WebSocket live stage stream | Same JSON events as SSE |
| `GET /api/targets/{id}/light-curve` | Phase-folded light curve (`?period=&mission=&quarter=`) | Re-folds cached flux on arbitrary `trialPeriod` (`TRIAL PERIOD` stepper in UI) |
| `GET /api/targets/{id}/periodogram` | BLS periodogram (`[{ period, power, isPeak }]`) | Normalized `0.0–1.0` |
| `GET /api/targets/{id}/odd-even` | Odd vs even transit overlay (`[{ phase, odd, even }]`) | Matches `TransitComparisonChart.tsx` |
| `GET /api/targets/{id}/continuous` | Raw vs detrended continuous time series (`[{ time, raw, detrended, flareId }]`) | Matches `FlareLightCurveChart.tsx` |
| `GET /api/targets/{id}/dossier` | Downloadable dossier (`?format=pdf\|html\|json`) | Default `pdf` (falls back to `html` with `X-Dossier-Fallback` header if WeasyPrint GTK libs unavailable on Windows) |

### Lightweight Auth Endpoints (matching `docs/Frontend.md` & `Auth.tsx`)
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- Stored in `UserStore` (Motor or local store), salted PBKDF2 password hashes (stdlib `hashlib.pbkdf2_hmac`), signed HMAC/JWT bearer token + HTTP-only cookie support. `/api/targets*` and `/api/analysis*` remain accessible without forcing auth so the workbench works immediately for reviewers.

---

## 8. Error Handling & Edge Cases

- **Slow / offline MAST or Gaia:** Network timeouts (`15s` default) gracefully fall back to cached data if present, or fail the job cleanly with `{ stage: "error", error: "MAST query timed out..." }` without crashing the server.
- **Short or noisy light curves:** If valid points `< 50` after NaN removal, return a structured validation error. Adapt Savitzky-Golay `window_length` dynamically if `len(flux) <= 101` so short sectors never raise `ValueError`.
- **No ML checkpoint present:** `ml_adapter.py` never crashes startup; `/api/health` reports `mlModelLoaded: false` and target records mark `modelSource: "heuristic_fallback"`.
- **WeasyPrint native dependencies on Windows:** Catch `OSError` on WeasyPrint import/render; serve valid Jinja2 HTML dossier (and `format=json` matching `exportTargetDossier`) when PDF rendering isn't available locally.
- **Frontend proxy:** Update `Frontend/webpack.config.js` (or document/add `/api` proxy to `http://localhost:8000`) when wiring frontend integration.

---

## 9. Testing Strategy

- **Unit tests (offline, deterministic synthetic light curves, no network):**
  - `test_preprocess_bls.py`: Transit injection recovery (BLS recovers known injected `period`, `t0`, `duration`, `depth`), re-folding at detuned period smears depth.
  - `test_vetting_gaia.py`: Odd/even depth mismatch triggers `fail`/`warn`; secondary eclipse at $\phi=0.5$ triggers `fail`/`warn`; $R_p = R_\star\sqrt{\text{depth}}$ and insolation flux math.
  - `test_ml_adapter.py`: Fallback scorer behavior + checkpoint loading path with mock/tiny PyTorch model.
  - `test_dossier.py`: Jinja2 HTML rendering and JSON dossier schema completeness (`candidate` terminology enforced, zero `"confirmed"`/`"discovery"` claims in `classification`, `statusLabel`, or dossier text).
- **API integration tests (`fastapi.testclient` / `httpx.AsyncClient`):**
  - `test_api_endpoints.py`: Health, pre-seeded 15 demo targets filter/detail, sync & async analysis jobs + SSE stream stages, re-fold light-curve, periodogram, odd-even, continuous, dossier export, auth signup/login/me.

---

## 10. Left to the Builder

- Exact list of 15 demo stars (must include at least Kepler-10, TOI-700, TRAPPIST-1, one clear eclipsing binary, and targets matching existing `Frontend/src/data/targets.js` IDs so the frontend switches seamlessly).
- Specific Savitzky-Golay / BLS grid tuning constants within `config.py`.
- Whether to include a `Frontend/webpack.config.js` `/api` devServer proxy update in the backend PR or as a separate quick follow-up.
