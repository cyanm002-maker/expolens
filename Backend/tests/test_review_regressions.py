import asyncio
import time as pytime
from unittest.mock import AsyncMock, MagicMock

from fastapi.testclient import TestClient
import httpx
import numpy as np
import pytest

from app.config import Settings
from app.db import LocalStore
from app.db.mongo import MongoStore
from app.main import create_app
from app.schemas.auth import UserProfile
from app.services.bls_service import BLSResult, run_bls
from app.services.gaia_service import estimate_planet_radius_earth, query_gaia_dr3
from app.services.mast_fetcher import TargetFetchError, fetch_light_curve, save_curve_cache
from app.services.preprocess import preprocess_light_curve
from app.services.target_resolver import DEMO_TARGET_SPECS, resolve_target
from app.services.vetting_service import vet_candidate
from scripts.seed_demo_stars import seed_demo_dataset


def test_bls_depth_err_and_radius_err_are_physically_sane():
    rng = np.random.default_rng(42)
    t = np.arange(0.0, 28.0, 0.02, dtype=np.float64)
    phase = ((t - 1.2 + 1.75) % 3.5) / 3.5 - 0.5
    dur_phase = (2.4 / 24.0) / 3.5
    flux = 1.0 + rng.normal(0.0, 100e-6, size=len(t))
    flux = np.where(np.abs(phase) <= 0.5 * dur_phase, flux - 1500e-6, flux)

    prep = preprocess_light_curve(t, flux)
    bls = run_bls(prep.time, prep.detrended_flux_ppm, min_period=0.5, max_period=15.0)
    _, rp_err = estimate_planet_radius_earth(bls.depth_ppm, 1.0, bls.depth_err)

    assert bls.depth_err < 250.0
    assert rp_err < 1.0


def test_bls_does_not_alias_eclipsing_binary_to_half_period():
    rng = np.random.default_rng(101)
    period = 2.4
    t0 = 0.8
    t = np.arange(0.0, 30.0, 0.015, dtype=np.float64)
    phase = ((t - t0 + 0.5 * period) % period) / period - 0.5
    half_w = 0.5 * (2.6 / 24.0) / period

    flux = 1.0 + rng.normal(0.0, 80e-6, size=len(t))
    in_prim = np.abs(phase) <= half_w
    in_sec = np.abs(np.abs(phase) - 0.5) <= half_w
    flux[in_prim] -= 6000e-6 * np.clip(1.0 - np.abs(phase[in_prim]) / half_w, 0.0, 1.0)
    flux[in_sec] -= 2800e-6 * np.clip(1.0 - np.abs(np.abs(phase[in_sec]) - 0.5) / half_w, 0.0, 1.0)

    prep = preprocess_light_curve(t, flux)
    bls = run_bls(prep.time, prep.detrended_flux_ppm, min_period=0.5, max_period=10.0)
    assert abs(bls.period - period) < 0.05


def test_minor_secondary_residual_on_deep_planet_does_not_fail():
    rng = np.random.default_rng(55)
    period = 7.47
    t0 = 1.9
    t = np.arange(0.0, 36.0, 0.02, dtype=np.float64)
    phase = ((t - t0 + 0.5 * period) % period) / period - 0.5
    half_w = 0.5 * (2.12 / 24.0) / period

    flux_ppm = rng.normal(0.0, 60.0, size=len(t))
    flux_ppm[np.abs(phase) <= half_w] -= 5200.0
    # Inject tiny ~3% baseline wiggle at phi=0.5 (155 ppm vs 5200 ppm primary)
    flux_ppm[np.abs(np.abs(phase) - 0.5) <= half_w] -= 155.0

    bls = BLSResult(
        period=period,
        period_err=0.0002,
        t0=t0,
        duration_hours=2.12,
        depth_ppm=5200.0,
        depth_err=40.0,
        snr=45.0,
        periodogram=[],
    )
    checks, _ = vet_candidate(t, flux_ppm, bls)
    sec = next(c for c in checks if c.name == "Secondary eclipse test")
    assert sec.status == "pass"


def test_seeded_demo_stars_accuracy(tmp_path):
    store = LocalStore(tmp_path)
    records = asyncio.run(seed_demo_dataset(tmp_path, store))
    by_id = {r.id: r for r in records}
    spec_by_id = {s.id: s for s in DEMO_TARGET_SPECS}

    assert by_id["lhs-1140-b"].classification == "Planet candidate"
    assert by_id["lhs-1140-b"].status != "warn"

    for eb_id in ("kic-9651668", "kic-10264202", "tic-388857263"):
        eb = by_id[eb_id]
        assert eb.status == "warn"
        assert eb.classification == "Eclipsing binary"
        assert abs(eb.period - spec_by_id[eb_id].period) / spec_by_id[eb_id].period < 0.05

    for r in records:
        assert r.radiusErr < 5.0
        assert r.depthErr < max(200.0, r.depthPpm * 1.5)


def test_hung_mast_and_gaia_threads_do_not_block_past_timeout(tmp_path, monkeypatch):
    import app.services.gaia_service as gs
    import app.services.mast_fetcher as mf

    def _slow_mast(*args, **kwargs):
        pytime.sleep(2.5)
        return {}

    def _slow_gaia(*args, **kwargs):
        pytime.sleep(2.5)
        return None

    monkeypatch.setattr(mf, "_query_mast_sync", _slow_mast)
    monkeypatch.setattr(gs, "_query_gaia_tap_sync", _slow_gaia)

    t0 = pytime.monotonic()
    with pytest.raises(TargetFetchError, match="timed out"):
        fetch_light_curve(resolve_target("TIC 999888777"), cache_dir=tmp_path, timeout_s=0.15)
    assert pytime.monotonic() - t0 < 0.9

    t1 = pytime.monotonic()
    g, _ = query_gaia_dr3(ra_deg=10.0, dec_deg=20.0, target_query="TIC 999888777", timeout_s=0.15)
    assert pytime.monotonic() - t1 < 0.9
    assert g.status == "review"


def test_gaia_masked_fields_and_nonpositive_parallax_do_not_invent_values(monkeypatch):
    import app.services.gaia_service as gs

    class _MaskedTable:
        colnames = ["SOURCE_ID", "ruwe", "parallax", "pm", "teff_gspphot", "phot_g_mean_mag"]

        def __len__(self):
            return 1

        def __getitem__(self, idx):
            return {
                "SOURCE_ID": 1234567890,
                "ruwe": np.ma.masked,
                "parallax": -0.4,
                "pm": np.ma.masked,
                "teff_gspphot": np.ma.masked,
                "phot_g_mean_mag": 14.2,
            }

    class _FakeJob:
        def get_results(self):
            return _MaskedTable()

    monkeypatch.setattr("astroquery.gaia.Gaia.cone_search_async", lambda *a, **kw: _FakeJob())
    gaia, stellar = query_gaia_dr3(ra_deg=10.0, dec_deg=20.0, target_query="Masked Star", timeout_s=2.0)

    assert gaia.sourceId == "1234567890"
    assert gaia.ruwe is None
    assert gaia.parallaxMas is None
    assert gaia.status == "review"
    assert stellar.distanceLy < 10000.0


def test_quarter_scoping_does_not_return_wrong_quarter_cache(tmp_path, monkeypatch):
    store = LocalStore(tmp_path)
    asyncio.run(seed_demo_dataset(tmp_path, store))

    import app.services.mast_fetcher as mf

    monkeypatch.setattr(
        mf,
        "_query_mast_sync",
        lambda *a, **kw: (_ for _ in ()).throw(TargetFetchError("No Q6 data")),
    )

    resolved_q6 = resolve_target("Kepler-10", mission="Kepler", quarter="Quarter 6")
    with pytest.raises(TargetFetchError, match="No Q6 data"):
        fetch_light_curve(resolved_q6, cache_dir=tmp_path)


def test_mongo_store_escapes_regex_and_translates_duplicate_key():
    async def _run():
        store = MongoStore.__new__(MongoStore)
        store._indexes_ready = True
        store._targets = MagicMock()
        captured_filt = {}

        def _fake_find(filt, proj):
            captured_filt.update(filt)
            cursor = MagicMock()
            cursor.sort.return_value = cursor
            cursor.to_list = AsyncMock(return_value=[])
            return cursor

        store._targets.find = _fake_find
        await store.list_targets(q="a[b(c.*", mission="Kepler$")
        assert captured_filt["mission"]["$regex"] == r"^Kepler\$$"
        assert captured_filt["$or"][0]["id"]["$regex"] == r"a\[b\(c\.\*"

        from pymongo.errors import DuplicateKeyError

        store._users = MagicMock()
        store._users.find_one = AsyncMock(return_value=None)
        store._users.insert_one = AsyncMock(side_effect=DuplicateKeyError("dup"))
        with pytest.raises(ValueError, match="already exists"):
            await store.create_user(UserProfile(name="A", email="a@b.com", role="Researcher"), "h")

    asyncio.run(_run())


def test_websocket_disconnect_and_short_curve_400_json(tmp_path):
    settings = Settings(cache_dir=tmp_path, ml_checkpoint_path=None, ml_config_path=None)
    app = create_app(settings=settings)

    with TestClient(app) as client:
        # Enqueue job and disconnect websocket cleanly
        resp = client.post("/api/analysis/run", json={"query": "Kepler-10", "sync": False})
        assert resp.status_code == 202
        job_id = resp.json()["jobId"]
        with client.websocket_connect(f"/api/analysis/jobs/{job_id}/ws") as ws:
            msg = ws.receive_json()
            assert msg["jobId"] == job_id

        # Overwrite trappist-1e cache with too-short curve (<50 points) -> HTTP 400 JSON
        save_curve_cache(
            cache_dir=tmp_path,
            cache_key="trappist-1e_tess_s26",
            time=np.linspace(0, 1, 20),
            flux=np.ones(20),
            mission="TESS",
            quarter="Sector 26",
            quarter_short="S26",
            also_alias_key="trappist-1e",
        )
        bad_lc = client.get("/api/targets/trappist-1e/light-curve")
        assert bad_lc.status_code == 400
        assert "error" in bad_lc.json()


def test_settings_auth_secret_not_static_hardcoded():
    s = Settings()
    assert s.auth_secret != "exolens-dev-secret-change-in-production"
    assert len(s.auth_secret) >= 32
