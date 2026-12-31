import json

from app.schemas.target import (
    GaiaDR3Info,
    StellarContext,
    TargetRecord,
    TransitGeometry,
    VettingCheck,
)
from app.services.dossier_service import compile_dossier


def _sample_target() -> TargetRecord:
    return TargetRecord(
        id="kepler-10",
        name="Kepler-10",
        catalogId="KIC 11904151",
        mission="Kepler",
        quarter="Quarter 3",
        quarterShort="Q3",
        status="confirmed",
        statusLabel="HIGH-PRIORITY CANDIDATE",
        classification="Planet candidate",
        confidence=96.4,
        ebProb=1.8,
        otherProb=1.8,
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
        t0=1.15,
        snr=18.4,
        coords="RA 19h 02m 43.1s · DEC +50° 14′ 28.7″",
        summary="Ultra-short-period rocky candidate orbiting a G-type main-sequence star.",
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
            note="Single-star astrometric solution.",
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
            insolationEarth=3480.0,
        ),
        vetting=[
            VettingCheck(
                name="Secondary eclipse test",
                detail="No significant occultation detected at phi = 0.50.",
                status="pass",
                label="PASS",
            ),
            VettingCheck(
                name="Odd / even transit depth",
                detail="Odd: 149 ppm vs Even: 155 ppm (consistent).",
                status="pass",
                label="PASS",
            ),
        ],
    )


def test_compile_dossier_html_enforces_candidate_terminology_and_dr4_note():
    target = _sample_target()
    out = compile_dossier(target, fmt="html")
    html = out.content.decode("utf-8")

    assert out.media_type == "text/html"
    assert out.fallback_used is False
    assert "Kepler-10" in html
    assert "KIC 11904151" in html
    assert "1.02" in html
    assert "candidate" in html.lower()
    assert "DR4" in html
    assert "confirmed planet" not in html.lower()
    assert "confirmed discovery" not in html.lower()


def test_compile_dossier_json_matches_frontend_contract():
    target = _sample_target()
    out = compile_dossier(target, fmt="json", trial_period=0.84)
    payload = json.loads(out.content.decode("utf-8"))

    assert out.media_type == "application/json"
    assert payload["target"] == "Kepler-10"
    assert payload["catalogId"] == "KIC 11904151"
    assert payload["parameters"]["trialPeriodDays"] == 0.84
    assert "classification" in payload
    assert "transitGeometry" in payload
    assert "gaiaDr3" in payload
    assert "vettingChecks" in payload
    assert "stellarContext" in payload


def test_compile_dossier_pdf_falls_back_to_html_when_weasyprint_gtk_missing(monkeypatch):
    import app.services.dossier_service as ds

    def _raise_gtk(*args, **kwargs):
        raise OSError("cannot load library 'gobject-2.0-0'")

    monkeypatch.setattr(ds, "_render_pdf_bytes", _raise_gtk)
    target = _sample_target()
    out = compile_dossier(target, fmt="pdf")

    assert out.fallback_used is True
    assert out.media_type == "text/html"
    assert out.filename.endswith(".html")
    assert b"Kepler-10" in out.content
