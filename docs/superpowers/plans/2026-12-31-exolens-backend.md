# ExoLens Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete `Backend/` FastAPI service suite for ExoLens — MAST/Lightkurve fetching with disk cache and 15 pre-seeded demo stars, preprocessing & Astropy BLS search, physics vetting & Gaia DR3 + habitable-zone insolation, `ML/` checkpoint inference adapter (with fallback), Jinja2/WeasyPrint dossier export, pluggable Motor/MongoDB + ARQ/Redis with local-dev fallbacks, SSE/WebSocket progress streaming, and lightweight auth.

**Architecture:** Modular FastAPI app under `Backend/app/` structured into `schemas/`, `db/` (`Store` protocol with `LocalStore` default and `MongoStore` via Motor), `workers/` (`JobRunner` protocol with `LocalAsyncRunner` default and `ArqRunner` via Redis), `services/` (pure scientific & pipeline functions), and `api/` (REST + SSE + WebSocket). External network/ML/PDF dependencies degrade gracefully on offline or Windows machines without Docker or GTK.

**Tech Stack:** Python 3.13, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, Motor (MongoDB), ARQ + Redis, Lightkurve, Astropy, Astroquery, NumPy, SciPy, PyTorch, scikit-learn, Jinja2, WeasyPrint, pytest, httpx.

**Spec:** `docs/superpowers/specs/2026-12-31-exolens-backend-design.md`

## Global Constraints

- Only add dependencies explicitly listed in the spec stack (`fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `motor`, `pymongo`, `arq`, `redis`, `lightkurve`, `astropy`, `astroquery`, `numpy`, `scipy`, `torch`, `scikit-learn`, `jinja2`, `weasyprint`, `httpx`, `pytest`).
- Never label any candidate `"confirmed discovery"` or `"confirmed planet"` in `classification`, `statusLabel`, or dossier text; keep `status` enum (`"confirmed" | "review" | "warn"`) strictly for frontend badge CSS compatibility while setting `statusLabel` to `"HIGH-PRIORITY CANDIDATE"`, `"NEEDS REVIEW"`, or `"LIKELY FALSE POSITIVE"`.
- Never use catalog disposition flags or `koi_score` as ML features.
- Use Gaia DR3; mention Gaia DR4 only as a future upgrade note.
- Leave `Frontend/` and `ML/` source files untouched; do not build the LLM Copilot agent.
- All outputs use UI units from `docs/Frontend.md`: period (`days`), depth (`ppm`), duration (`hours`), planet radius (`R⊕`), temperature (`K`), stellar radius/mass (`R☉`/`M☉`), distances (`ly`), orbital bounds (`AU`).

## Review Focus

1. **Short or sparse light curve (`< 101` cadences or heavy NaNs)** — `preprocess_light_curve` must adapt Savitzky-Golay `window_length` (odd, `<= len(valid)`) or raise a clean `ValueError` when `< 50` valid points remain instead of crashing with `scipy` `ValueError`. (Pinned in Task 3)
2. **Flat / zero-signal light curve or missing centroid columns** — `run_bls` and `vet_candidate` must handle flat noise (`snr` near 0) and missing `mom_centr`/`pos_corr` arrays by returning finite values and a `"review"` centroid check note instead of `NaN` or `KeyError`. (Pinned in Task 3 & Task 4)
3. **Missing `ML/src/data/preprocess.py` or missing `.pt` checkpoint** — `ml_adapter.score_candidate` must fall back cleanly to `heuristic_fallback` (and never raise `ModuleNotFoundError` or crash FastAPI startup). (Pinned in Task 5)
4. **Slow / offline MAST or Gaia TAP queries** — `mast_fetcher` and `gaia_service` must enforce timeouts and fall back to pre-cached demo/disk data or return an explicit `error` / unverified status without blocking the event loop. (Pinned in Task 4 & Task 5)
5. **Windows WeasyPrint missing GTK/Pango native libs** — `dossier_service.compile_dossier` must catch `OSError`/`ImportError` on WeasyPrint PDF rendering and serve valid Jinja2 HTML with `X-Dossier-Fallback: html` rather than HTTP 500. (Pinned in Task 6)

---

### Task 1: Project Scaffolding, Config & Pydantic v2 Schemas

**Files:**
- Create: `Backend/requirements.txt`
- Create: `Backend/.env.example`
- Create: `Backend/app/__init__.py`
- Create: `Backend/app/config.py`
- Create: `Backend/app/schemas/__init__.py`
- Create: `Backend/app/schemas/common.py`
- Create: `Backend/app/schemas/target.py`
- Create: `Backend/app/schemas/analysis.py`
- Create: `Backend/app/schemas/auth.py`
- Test: `Backend/tests/test_schemas.py`

**Interfaces:**
- Produces: `Settings`, `get_settings()` in `Backend/app/config.py`; `PipelineStage`, `HealthResponse`, `ErrorResponse` in `common.py`; `TargetRecord`, `TargetSummary`, `StellarContext`, `TransitGeometry`, `GaiaDR3Info`, `VettingCheck`, `FlareEvent` in `target.py`; `AnalysisRequest`, `AnalysisJobResponse`, `JobStatusResponse`, `LightCurvePoint`, `LightCurveBin`, `LightCurveResponse`, `PeriodogramPoint`, `OddEvenPoint`, `ContinuousPoint` in `analysis.py`; `SignupRequest`, `LoginRequest`, `UserProfile`, `AuthResponse` in `auth.py`.

- [ ] **Step 1: Install backend dependencies from the approved stack and create `Backend/requirements.txt` & `Backend/.env.example`**

Create `Backend/requirements.txt` pinning `>=` versions for `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `motor`, `pymongo`, `arq`, `redis`, `lightkurve`, `astropy`, `astroquery`, `numpy`, `scipy`, `torch`, `scikit-learn`, `jinja2`, `weasyprint`, `httpx`, `pytest`.
Install missing packages (`motor`, `arq`, `lightkurve`, `astropy`, `astroquery`, `weasyprint`):
Run: `pip install motor arq lightkurve astropy astroquery weasyprint`
Expected: Exit code 0 (`Successfully installed ...`).

- [ ] **Step 2: Write the failing schema & config tests in `Backend/tests/test_schemas.py`**

```python
from app.config import Settings
from app.schemas.target import TargetRecord, VettingCheck, GaiaDR3Info, StellarContext, TransitGeometry
from app.schemas.analysis import AnalysisRequest, LightCurveResponse

def test_settings_defaults():
    s = Settings()
    assert s.mongodb_uri is None
    assert s.redis_url is None
    assert s.max_sectors == 4

def test_target_record_camel_case_serialization():
    rec = TargetRecord(
        id="kepler-10",
        name="Kepler-10",
        catalogId="KIC 11904151",
        mission="Kepler",
        quarter="Quarter 3",
        quarterShort="Q3",
        status="review",
        statusLabel="NEEDS REVIEW",
        classification="Planet candidate",
        confidence=97.0,
        ebProb=1.4,
        otherProb=1.6,
        period=0.83749,
        periodErr=0.00002,
        depthPpm=152.0,
        depthErr=11.0,
        durationHours=1.81,
        durationErr=0.08,
        radiusEarth=1.43,
        radiusErr=0.08,
        eqTempK=2165,
        eqTempErr=90,
        snr=18.4,
        coords="RA 19h 02m 43.1s · DEC +50° 14′ 28.7″",
        summary="Rocky candidate.",
        transitGeometry=TransitGeometry(
            impactParameter=0.24, aOverRstar=3.45, morphology="Flat-bottomed U-profile",
            oddDepthPpm=149.0, evenDepthPpm=155.0, oddEvenSigma=0.4,
        ),
        gaiaDr3=GaiaDR3Info(
            sourceId="2132155017099178624", ruwe=1.02, parallaxMas=5.36,
            properMotionMasYr=42.8, crowding=0.99, status="verified", note="Single star.",
        ),
        stellar=StellarContext(
            spectralType="G-type", teffK=5708, radiusSolar=1.06, massSolar=0.91,
            logG=4.34, metallicity=-0.15, distanceLy=608.0, magnitude=10.96,
            hzInnerAu=0.88, hzOuterAu=1.56, semiMajorAu=0.017,
        ),
        vetting=[VettingCheck(name="SNR", detail="OK", status="pass", label="PASS")],
    )
    dumped = rec.model_dump()
    assert dumped["catalogId"] == "KIC 11904151"
    assert dumped["modelSource"] == "heuristic_fallback"
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pytest Backend/tests/test_schemas.py -v` (with `PYTHONPATH=Backend`)
Expected: FAIL with `ModuleNotFoundError: No module named 'app'`.

- [ ] **Step 4: Implement `Backend/app/config.py` and `Backend/app/schemas/*.py`**

Implement `Settings(BaseSettings)` with env prefix `EXOLENS_` (`mongodb_uri`, `mongodb_db="exolens"`, `redis_url`, `cache_dir` defaulting to `<repo>/data/cache`, `ml_checkpoint_path`, `ml_config_path`, `max_sectors=4`, `network_timeout_s=15.0`, `auth_secret`, `cors_origins=["http://localhost:3000"]`).
Implement all Pydantic v2 models using exact `camelCase` field names matching `Frontend/src/data/targets.js` and `docs/Frontend.md`, plus `modelSource: Literal["pytorch_checkpoint", "heuristic_fallback"] = "heuristic_fallback"`, optional `gradcam`, and `allowedRoles` on `SignupRequest`.

- [ ] **Step 5: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_schemas.py -v`
Expected: PASS.
Commit: `git add Backend/requirements.txt Backend/.env.example Backend/app Backend/tests/test_schemas.py && git commit -m "feat(backend): scaffold config and Pydantic v2 schemas"`

---

### Task 2: Pluggable Persistence Layer (`LocalStore` + `MongoStore`)

**Files:**
- Create: `Backend/app/db/__init__.py`
- Create: `Backend/app/db/base.py`
- Create: `Backend/app/db/local.py`
- Create: `Backend/app/db/mongo.py`
- Test: `Backend/tests/test_store.py`

**Interfaces:**
- Consumes: `TargetRecord`, `JobStatusResponse`, `UserProfile` from `app.schemas`.
- Produces: `AppStore` protocol (`upsert_target`, `get_target`, `list_targets`, `upsert_job`, `get_job`, `create_user`, `get_user_by_email`, `close`) + `LocalStore(base_dir: Path)` + `MongoStore(uri: str, db_name: str)` + `create_store(settings: Settings) -> AppStore`.

- [ ] **Step 1: Write the failing store tests in `Backend/tests/test_store.py`**

Test `LocalStore(tmp_path)` round-tripping `TargetRecord` (with filter by `q`, `status`, `mission`), `JobStatusResponse` stage updates, and `UserProfile` creation + duplicate-email rejection (`ValueError`), plus verifying `create_store(Settings())` returns `LocalStore` when `mongodb_uri` is `None`.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_store.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.db'`.

- [ ] **Step 3: Implement `base.py`, `local.py`, `mongo.py`, and `create_store`**

`LocalStore` stores JSON files atomically (write `.tmp` then `os.replace`) under `base_dir / "store"` protected by an `asyncio.Lock` per entity collection. `MongoStore` uses `motor.motor_asyncio.AsyncIOMotorClient` with `targets`, `jobs`, `users` collections indexed on `id` / `jobId` / `email` (`_id` stripped on reads).

- [ ] **Step 4: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_store.py -v`
Expected: PASS.
Commit: `git add Backend/app/db Backend/tests/test_store.py && git commit -m "feat(backend): add pluggable LocalStore and Motor MongoStore"`

---

### Task 3: Preprocessing, Astropy BLS, Phase-Folding & Re-Fold Service

**Files:**
- Create: `Backend/app/services/__init__.py`
- Create: `Backend/app/services/preprocess.py`
- Create: `Backend/app/services/bls_service.py`
- Test: `Backend/tests/test_preprocess_bls.py`

**Interfaces:**
- Produces:
  - `PreprocessedCurve` dataclass (`time`, `raw_flux`, `detrended_flux_ppm`, `centr_x`, `centr_y`)
  - `preprocess_light_curve(time: np.ndarray, flux: np.ndarray, flux_err: np.ndarray | None = None, centr_x: np.ndarray | None = None, centr_y: np.ndarray | None = None, detrend_window_length: int = 101, detrend_polyorder: int = 2, sigma_clip_high: float = 3.0) -> PreprocessedCurve`
  - `build_global_local_views(time: np.ndarray, detrended_flux: np.ndarray, period: float, t0: float, duration_hours: float, global_bins: int = 2001, local_bins: int = 201, local_half_width_durations: float = 4.0) -> dict[str, np.ndarray]`
  - `BLSResult` dataclass (`period`, `period_err`, `t0`, `duration_hours`, `depth_ppm`, `depth_err`, `snr`, `periodogram`)
  - `run_bls(time: np.ndarray, flux_ppm: np.ndarray, min_period: float = 0.5, max_period: float = 40.0) -> BLSResult`
  - `fold_for_ui(time: np.ndarray, flux_ppm: np.ndarray, period: float, t0: float, duration_hours: float) -> dict[str, Any]` (returns `cadences`, `bins`, `oddEven`, `continuous`)

- [ ] **Step 1: Write failing unit tests in `Backend/tests/test_preprocess_bls.py`**

Include tests for:
1. Synthetic box transit injection (`period=3.5`, `t0=1.2`, `duration_hours=2.4`, `depth_ppm=1500`): `preprocess_light_curve` + `run_bls` recovers `period` within `0.02 d` and `depth_ppm` within `25%`, with `snr > 7.1`.
2. Re-folding via `fold_for_ui` at `period=3.5` shows deep dip at `phase ≈ 0.0`, while detuned `period=3.9` smears the binned minimum depth by `> 40%`.
3. `build_global_local_views` returns `global_view` shape `(2001,)` and `local_view` shape `(201,)` with finite normalized values matching `ML/configs/config.yaml`.
4. **Review Focus #1 (short/NaN curve):** 70-point curve with 10 NaNs succeeds with adapted Savitzky-Golay window; 30-point curve raises `ValueError`.
5. **Review Focus #2 (flat pure noise):** Flat Gaussian noise returns finite `BLSResult` with `snr >= 0.0` and `len(periodogram) > 0` without NaNs.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_preprocess_bls.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `preprocess.py` and `bls_service.py`**

Use `scipy.signal.savgol_filter` (clamping `window_length` to largest odd integer `<= len(valid)` and `> polyorder`), upper-only sigma clipping (`sigma_clip_high=3.0` so deep transits stay intact), `astropy.timeseries.BoxLeastSquares`, and binned phase-folding centered at `phase ∈ [-0.5, 0.5]`.

- [ ] **Step 4: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_preprocess_bls.py -v`
Expected: PASS.
Commit: `git add Backend/app/services Backend/tests/test_preprocess_bls.py && git commit -m "feat(backend): implement preprocessing, Astropy BLS, and phase-folding"`

---

### Task 4: Physics Vetting Checks & Gaia DR3 + Habitable-Zone Insolation

**Files:**
- Create: `Backend/app/services/vetting_service.py`
- Create: `Backend/app/services/gaia_service.py`
- Test: `Backend/tests/test_vetting_gaia.py`

**Interfaces:**
- Consumes: `TransitGeometry`, `VettingCheck`, `GaiaDR3Info`, `StellarContext` from `app.schemas.target`; `BLSResult` from `bls_service.py`.
- Produces:
  - `vet_candidate(time: np.ndarray, flux_ppm: np.ndarray, bls: BLSResult, centr_x: np.ndarray | None = None, centr_y: np.ndarray | None = None) -> tuple[list[VettingCheck], TransitGeometry]`
  - `estimate_planet_radius_earth(depth_ppm: float, stellar_radius_solar: float, depth_err_ppm: float = 0.0) -> tuple[float, float]`
  - `compute_insolation_and_hz(teff_k: float, radius_solar: float, mass_solar: float, period_days: float) -> dict[str, float]` (`semiMajorAu`, `eqTempK`, `insolationEarth`, `hzInnerAu`, `hzOuterAu`)
  - `query_gaia_dr3(ra_deg: float | None, dec_deg: float | None, target_query: str, cached_gaia: GaiaDR3Info | None = None, cached_stellar: StellarContext | None = None, timeout_s: float = 15.0) -> tuple[GaiaDR3Info, StellarContext]`

- [ ] **Step 1: Write failing unit tests in `Backend/tests/test_vetting_gaia.py`**

Include tests for:
1. Clean U-shaped planetary transit yields `pass` on odd/even depth, secondary eclipse, morphology, epoch stability, and SNR (`>= 7.1`).
2. Injected alternating odd (`1000 ppm`) vs even (`2500 ppm`) transit triggers `oddEvenSigma > 3.0` and `"fail"` on `"Odd / even transit depth"` with human-readable reason.
3. Injected secondary eclipse at `phase = 0.5` (`1200 ppm`) triggers `"fail"` on `"Secondary eclipse test"`.
4. **Review Focus #2 (missing centroid columns):** Passing `centr_x=None, centr_y=None` returns `"review"` for `"Pixel centroid shift"` with an explicit explanatory detail instead of raising.
5. `estimate_planet_radius_earth(10000.0, 1.0)` returns `~10.9` $R_\oplus$ ($R_p = R_\star \sqrt{\text{depth}}$); `compute_insolation_and_hz(5778, 1.0, 1.0, 365.25)` returns `semiMajorAu ≈ 1.0`, `insolationEarth ≈ 1.0`.
6. **Review Focus #4 (offline/timeout Gaia):** Mocking `astroquery.gaia.Gaia` timeout falls back cleanly to cached Gaia/stellar metadata (or safe unverified placeholder marked `"review"`) without raising.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_vetting_gaia.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `vetting_service.py` and `gaia_service.py`**

Implement all 6 physics vetting checks, $R_p = R_\star \sqrt{\text{depth}}$, Kopparapu-style HZ bounds, $S/S_\oplus$, and thread-offloaded (`asyncio.to_thread` / sync wrapper with timeout) Gaia DR3 cone search via `astroquery.gaia.Gaia` + fallback.

- [ ] **Step 4: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_vetting_gaia.py -v`
Expected: PASS.
Commit: `git add Backend/app/services/vetting_service.py Backend/app/services/gaia_service.py Backend/tests/test_vetting_gaia.py && git commit -m "feat(backend): add physics vetting checks and Gaia DR3 + HZ service"`

---

### Task 5: ML Adapter, MAST/Lightkurve Fetcher & 15 Pre-Cached Demo Stars

**Files:**
- Create: `Backend/app/services/target_resolver.py`
- Create: `Backend/app/services/mast_fetcher.py`
- Create: `Backend/app/services/ml_adapter.py`
- Create: `Backend/scripts/seed_demo_stars.py`
- Test: `Backend/tests/test_ml_adapter.py`

**Interfaces:**
- Consumes: `preprocess.py`, `bls_service.py`, `vetting_service.py`, `gaia_service.py`, `LocalStore`, `ML/src/models/cnn_transformer.py`.
- Produces:
  - `resolve_target(query: str, mission: str | None = None, quarter: str | None = None) -> ResolvedTarget`
  - `fetch_light_curve(resolved: ResolvedTarget, cache_dir: Path, max_sectors: int = 4, timeout_s: float = 15.0) -> FetchedLightCurve`
  - `MLScoreResult` dataclass & `MLClassifierAdapter(checkpoint_path: Path | None, config_path: Path | None).score(global_view, local_view, bls, vetting) -> MLScoreResult`
  - `seed_demo_dataset(cache_dir: Path, store: AppStore) -> list[TargetRecord]` (creates 15 pre-cached demo stars with cached `.npz` light curves including `kepler-10`, `toi-700-d`, `trappist-1e`, and eclipsing binaries)

- [ ] **Step 1: Write failing tests in `Backend/tests/test_ml_adapter.py`**

Include tests for:
1. **Review Focus #3 (missing `ML/src/data/preprocess.py` / checkpoint):** `MLClassifierAdapter(checkpoint_path=None, config_path=None)` initializes cleanly (`is_model_loaded == False`) and returns `modelSource == "heuristic_fallback"`, `classification` in `{"Planet candidate", "Eclipsing binary", "Likely false positive"}`, and `statusLabel` never containing `"CONFIRMED"`.
2. Saving a tiny `ExoplanetCNNTransformer` state dict to a temp `.pt` checkpoint loads via `MLClassifierAdapter` (`is_model_loaded == True`, `modelSource == "pytorch_checkpoint"`) and returns bounded probabilities `[0, 100]`.
3. **Review Focus #4 (MAST timeout/offline fallback):** When `lightkurve.search_lightcurve` raises `TimeoutError` for a seeded demo target (e.g. `Kepler-10`), `fetch_light_curve` loads the local `.npz` cache cleanly; for an unknown target offline, raises a clear `TargetFetchError`.
4. `seed_demo_dataset` produces 15 distinct targets including at least 1 known planet candidate (`kepler-10`) and 1 eclipsing binary (`status == "warn"`).

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_ml_adapter.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `target_resolver.py`, `mast_fetcher.py`, `ml_adapter.py`, and `seed_demo_stars.py`**

Scope cache keys by `(slug, mission, quarter_short)` when a quarter/sector is given; run `seed_demo_stars.py` to generate deterministic cached `.npz` curves and metadata under `data/cache/`. Ensure `ml_adapter.py` never imports missing `src.data.preprocess` unconditionally and strictly enforces candidate-only `classification` and `statusLabel`.

- [ ] **Step 4: Run tests & seed script to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_ml_adapter.py -v`
Expected: PASS.
Commit: `git add Backend/app/services/target_resolver.py Backend/app/services/mast_fetcher.py Backend/app/services/ml_adapter.py Backend/scripts/seed_demo_stars.py Backend/tests/test_ml_adapter.py && git commit -m "feat(backend): add ML adapter, MAST disk cache fetcher, and 15 demo stars"`

---

### Task 6: Dossier Compiler (Jinja2 HTML + WeasyPrint PDF Fallback + JSON)

**Files:**
- Create: `Backend/app/templates/dossier.html.j2`
- Create: `Backend/app/services/dossier_service.py`
- Test: `Backend/tests/test_dossier.py`

**Interfaces:**
- Consumes: `TargetRecord` from `app.schemas.target`.
- Produces: `DossierOutput` dataclass (`content: bytes`, `media_type: str`, `filename: str`, `fallback_used: bool`) + `weasyprint_available() -> bool` + `compile_dossier(target: TargetRecord, fmt: Literal["pdf", "html", "json"] = "pdf", trial_period: float | None = None) -> DossierOutput`.

- [ ] **Step 1: Write failing tests in `Backend/tests/test_dossier.py`**

Include tests for:
1. `compile_dossier(target, fmt="html")` returns HTML containing `target.name`, `target.catalogId`, Gaia DR3 RUWE, `"candidate"` terminology, Gaia DR4 future-upgrade note, and **zero** occurrences of `"confirmed planet"` or `"confirmed discovery"`.
2. `compile_dossier(target, fmt="json")` returns JSON matching `Frontend/src/utils/dossier.ts` keys (`target`, `catalogId`, `classification`, `parameters`, `transitGeometry`, `gaiaDr3`, `vettingChecks`, `stellarContext`).
3. **Review Focus #5 (Windows missing GTK):** Monkeypatching WeasyPrint `HTML(...).write_pdf` to raise `OSError("cannot load library 'gobject-2.0-0'")` causes `compile_dossier(target, fmt="pdf")` to return `media_type == "text/html"` with `fallback_used == True` rather than raising.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_dossier.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `dossier.html.j2` and `dossier_service.py`**

Render a clean publication-style HTML dossier (summary card, inline SVG phase-fold sparkline, BLS/planet parameters, 6 vetting rows, Gaia DR3 & HZ context, DR4 future-upgrade footnote) and try WeasyPrint PDF conversion with `OSError`/`ImportError` HTML fallback.

- [ ] **Step 4: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_dossier.py -v`
Expected: PASS.
Commit: `git add Backend/app/templates Backend/app/services/dossier_service.py Backend/tests/test_dossier.py && git commit -m "feat(backend): add Jinja2 dossier compiler with WeasyPrint PDF fallback"`

---

### Task 7: Background Job Runner (Local Asyncio + ARQ/Redis) & Pipeline Orchestrator

**Files:**
- Create: `Backend/app/workers/__init__.py`
- Create: `Backend/app/workers/base.py`
- Create: `Backend/app/workers/local_runner.py`
- Create: `Backend/app/workers/arq_worker.py`
- Create: `Backend/app/services/pipeline.py`
- Test: `Backend/tests/test_pipeline.py`

**Interfaces:**
- Consumes: `AppStore`, `resolve_target`, `fetch_light_curve`, `preprocess_light_curve`, `run_bls`, `build_global_local_views`, `fold_for_ui`, `vet_candidate`, `query_gaia_dr3`, `estimate_planet_radius_earth`, `compute_insolation_and_hz`, `MLClassifierAdapter`.
- Produces:
  - `AnalysisPipeline.run(request: AnalysisRequest, emit: Callable[[PipelineEvent], Awaitable[None]]) -> TargetRecord`
  - `JobRunner` protocol (`enqueue`, `subscribe`, `close`) + `LocalAsyncRunner` + `ArqRunner` + `create_job_runner(settings, store, pipeline) -> JobRunner`.

- [ ] **Step 1: Write failing pipeline & runner tests in `Backend/tests/test_pipeline.py`**

Test that `AnalysisPipeline.run` on `AnalysisRequest(query="Kepler-10")` emits stages in strict order `["fetching", "detrending", "searching", "classifying", "done"]`, persists the `TargetRecord` and curve cache into `LocalStore`, and that `LocalAsyncRunner.enqueue` streams those events to a subscriber and updates job status to `"done"`. Also test error stage emission (`"error"`) when an unknown target fails offline.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_pipeline.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `workers/*.py` and `pipeline.py`**

Implement `AnalysisPipeline` connecting every service stage cleanly; implement `LocalAsyncRunner` (in-memory `asyncio.Queue` fan-out per `job_id` + `asyncio.create_task`) and `ArqRunner` (`arq.create_pool` + Redis Pub/Sub channel `exolens:job:{job_id}` + `WorkerSettings` class).

- [ ] **Step 4: Run tests to verify they pass & commit**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_pipeline.py -v`
Expected: PASS.
Commit: `git add Backend/app/workers Backend/app/services/pipeline.py Backend/tests/test_pipeline.py && git commit -m "feat(backend): add pipeline orchestrator and Local/ARQ job runners"`

---

### Task 8: FastAPI App, All API Routes, SSE/WS Streaming & Auth

**Files:**
- Create: `Backend/app/main.py`
- Create: `Backend/app/api/__init__.py`
- Create: `Backend/app/api/router.py`
- Create: `Backend/app/api/health.py`
- Create: `Backend/app/api/auth.py`
- Create: `Backend/app/api/targets.py`
- Create: `Backend/app/api/analysis.py`
- Create: `Backend/tests/conftest.py`
- Create: `Backend/tests/test_api_endpoints.py`

**Interfaces:**
- Consumes: `Settings`, `AppStore`, `JobRunner`, `AnalysisPipeline`, `MLClassifierAdapter`, `compile_dossier`, `fold_for_ui`, `seed_demo_dataset`.
- Produces: ASGI `app` in `Backend/app/main.py` exposing `/docs`, `/api/health`, `/api/auth/{signup,login,logout,me}`, `/api/targets`, `/api/targets/{id}`, `/api/targets/{id}/{light-curve,periodogram,odd-even,continuous,dossier}`, `/api/analysis/run`, `/api/analysis/jobs/{job_id}`, `/api/analysis/jobs/{job_id}/stream` (SSE), `/api/analysis/jobs/{job_id}/ws` (WebSocket).

- [ ] **Step 1: Write failing integration tests in `Backend/tests/conftest.py` and `Backend/tests/test_api_endpoints.py`**

Using `httpx.AsyncClient` + `ASGITransport(app=app)` (with temp `cache_dir`), test:
1. `GET /api/health` returns `200` with `store == "local"`, `queue == "local"`, and `demoTargetsCount == 15`.
2. `GET /api/targets` returns 15 seeded targets; `?status=warn` filters to eclipsing binaries; `GET /api/targets/kepler-10` returns full `TargetRecord`; unknown ID returns `404` with `{"error": ...}`.
3. `POST /api/analysis/run` (`sync=true` and async job polling + SSE `/stream` reading `fetching`..`done` events) completes cleanly for `Kepler-10`.
4. `GET /api/targets/kepler-10/light-curve?period=1.1`, `/periodogram`, `/odd-even`, `/continuous`, and `/dossier?format=html|json|pdf` all return `200` with expected shapes.
5. `POST /api/auth/signup`, `/login`, `GET /api/auth/me`, `POST /api/auth/logout` cycle works with bearer token + `401` on invalid credentials.

- [ ] **Step 2: Run test to verify it fails**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests/test_api_endpoints.py -v`
Expected: FAIL with `ModuleNotFoundError`.

- [ ] **Step 3: Implement `Backend/app/main.py` and `Backend/app/api/*.py`**

Add lifespan initialization (seed demo targets if empty, load `MLClassifierAdapter`), global exception handlers returning `{ "error": "..." }` matching `docs/Frontend.md`, CORS middleware, SSE `StreamingResponse` (`text/event-stream`), WebSocket handler, and PBKDF2 + HMAC-SHA256 signed JWT/token auth.

- [ ] **Step 4: Run full test suite and verify uvicorn startup**

Run: `$env:PYTHONPATH="D:\expolens\Backend"; pytest Backend/tests -v`
Expected: All unit & integration tests PASS with 0 failures.
Commit: `git add Backend/app/main.py Backend/app/api Backend/tests && git commit -m "feat(backend): add FastAPI routes, SSE/WS streaming, and auth endpoints"`
