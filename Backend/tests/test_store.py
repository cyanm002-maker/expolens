import asyncio

import pytest

from app.config import Settings
from app.db import LocalStore, MongoStore, create_store
from app.schemas.analysis import JobStatusResponse
from app.schemas.auth import UserProfile
from app.schemas.target import (
    GaiaDR3Info,
    StellarContext,
    TargetRecord,
    TransitGeometry,
    VettingCheck,
)


def _sample_target(
    target_id: str = "kepler-10",
    name: str = "Kepler-10",
    catalog_id: str = "KIC 11904151",
    mission: str = "Kepler",
    status: str = "review",
    confidence: float = 97.0,
) -> TargetRecord:
    return TargetRecord(
        id=target_id,
        name=name,
        catalogId=catalog_id,
        mission=mission,
        quarter="Quarter 3" if mission == "Kepler" else "Sector 14",
        quarterShort="Q3" if mission == "Kepler" else "S14",
        status=status,
        statusLabel="NEEDS REVIEW" if status == "review" else "LIKELY FALSE POSITIVE",
        classification="Planet candidate" if status != "warn" else "Eclipsing binary",
        confidence=confidence,
        ebProb=1.4 if status != "warn" else 79.0,
        otherProb=1.6 if status != "warn" else 6.4,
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
        summary=f"Summary for {name}.",
        transitGeometry=TransitGeometry(
            impactParameter=0.24,
            aOverRstar=3.45,
            morphology="Flat-bottomed U-profile",
            oddDepthPpm=149.0,
            evenDepthPpm=155.0,
            oddEvenSigma=0.4,
        ),
        gaiaDr3=GaiaDR3Info(
            sourceId="2132155017099178624",
            ruwe=1.02,
            parallaxMas=5.36,
            properMotionMasYr=42.8,
            crowding=0.99,
            status="verified",
            note="Single star.",
        ),
        stellar=StellarContext(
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
        ),
        vetting=[VettingCheck(name="SNR", detail="OK", status="pass", label="PASS")],
    )


def test_create_store_defaults_to_local(tmp_path):
    store = create_store(Settings(cache_dir=tmp_path))
    assert isinstance(store, LocalStore)


def test_local_store_targets_jobs_and_users(tmp_path):
    async def scenario():
        store = LocalStore(tmp_path)
        t1 = _sample_target("kepler-10", "Kepler-10", "KIC 11904151", "Kepler", "review", 97.0)
        t2 = _sample_target("kic-9651668", "KIC 9651668", "KIC 9651668", "TESS", "warn", 79.0)
        await store.upsert_target(t1)
        await store.upsert_target(t2)

        fetched = await store.get_target("kepler-10")
        assert fetched is not None
        assert fetched.name == "Kepler-10"

        by_q = await store.list_targets(q="11904151")
        assert [t.id for t in by_q] == ["kepler-10"]

        by_status = await store.list_targets(status="warn")
        assert [t.id for t in by_status] == ["kic-9651668"]

        by_mission = await store.list_targets(mission="TESS")
        assert [t.id for t in by_mission] == ["kic-9651668"]

        job = JobStatusResponse(
            jobId="job-1",
            query="Kepler-10",
            stage="fetching",
            progress=20,
            message="Fetching MAST",
        )
        await store.upsert_job(job)
        job.stage = "done"
        job.progress = 100
        job.targetId = "kepler-10"
        await store.upsert_job(job)

        saved_job = await store.get_job("job-1")
        assert saved_job is not None
        assert saved_job.stage == "done"
        assert saved_job.targetId == "kepler-10"

        user = UserProfile(name="Mara Gellert", email="Mara@ExoLens.org", role="Researcher")
        created = await store.create_user(user, password_hash="pbkdf2$abc")
        assert created.email == "mara@exolens.org"

        found = await store.get_user_by_email("MARA@exolens.org")
        assert found is not None
        assert found[0].name == "Mara Gellert"
        assert found[1] == "pbkdf2$abc"

        with pytest.raises(ValueError, match="already exists"):
            await store.create_user(user, password_hash="other")

        await store.close()

    asyncio.run(scenario())


def test_create_store_selects_mongo_when_uri_set(tmp_path):
    store = create_store(Settings(cache_dir=tmp_path, mongodb_uri="mongodb://localhost:27017"))
    assert isinstance(store, MongoStore)
