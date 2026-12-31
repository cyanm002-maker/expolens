from app.config import Settings
from app.schemas.analysis import AnalysisRequest, LightCurveResponse
from app.schemas.target import (
    GaiaDR3Info,
    StellarContext,
    TargetRecord,
    TransitGeometry,
    VettingCheck,
)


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
    dumped = rec.model_dump()
    assert dumped["catalogId"] == "KIC 11904151"
    assert dumped["modelSource"] == "heuristic_fallback"


def test_analysis_request_and_light_curve_response():
    req = AnalysisRequest(query="Kepler-10", mission="Kepler", quarter="Quarter 3", sync=True)
    assert req.query == "Kepler-10"
    assert req.sync is True

    lc = LightCurveResponse(
        cadences=[{"phase": -0.1, "flux": 2.0}, {"phase": 0.0, "flux": -150.0}],
        bins=[{"phase": 0.0, "flux": -150.0, "inTransit": True}],
    )
    assert lc.bins[0].inTransit is True
