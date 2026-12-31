"""Target identifier normalization and demo target registry."""

from __future__ import annotations

from dataclasses import dataclass, field
import re

from app.schemas.target import FlareEvent, GaiaDR3Info, MissionName, StellarContext


@dataclass(frozen=True)
class DemoTargetSpec:
    """Built-in specification for pre-cached ExoLens demo stars."""

    id: str
    name: str
    catalog_id: str
    mission: MissionName
    quarter: str
    quarter_short: str
    coords: str
    ra_deg: float
    dec_deg: float
    seed: int
    summary: str
    period: float
    t0: float
    duration_hours: float
    depth_ppm: float
    is_eb: bool
    odd_depth_ppm: float
    even_depth_ppm: float
    secondary_depth_ppm: float
    centroid_offset_px: float
    gaia: GaiaDR3Info
    stellar: StellarContext
    flares: list[FlareEvent] = field(default_factory=list)


@dataclass(frozen=True)
class ResolvedTarget:
    """Normalized target query ready for MAST/cache lookup."""

    id: str
    name: str
    catalog_id: str
    mission: MissionName
    quarter: str
    quarter_short: str
    ra_deg: float | None = None
    dec_deg: float | None = None
    coords: str = "RA — · DEC —"
    seed: int = 42
    summary: str = "Automated light-curve transit search and physics vetting candidate."
    demo_spec: DemoTargetSpec | None = None


def _short_quarter(mission: MissionName, quarter: str) -> str:
    q = quarter.strip()
    if not q or q.lower() in {"all", "stitched", "all sectors", "all quarters"}:
        return "ALL"
    m = re.search(r"(\d+)", q)
    num = m.group(1) if m else "1"
    prefix = "S" if mission == "TESS" else ("C" if mission == "K2" else "Q")
    return f"{prefix}{num}"


def parse_quarter_number(quarter: str | None) -> int | None:
    """Extract integer sector/quarter/campaign number, or None for all."""
    if not quarter:
        return None
    if quarter.strip().lower() in {"all", "stitched", "all sectors", "all quarters"}:
        return None
    m = re.search(r"(\d+)", quarter)
    return int(m.group(1)) if m else None


def _default_quarter(mission: MissionName) -> tuple[str, str]:
    if mission == "TESS":
        return "All Sectors", "ALL"
    if mission == "K2":
        return "All Campaigns", "ALL"
    return "All Quarters", "ALL"


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-")
    return slug or "target-unknown"


def _make_demo_specs() -> list[DemoTargetSpec]:
    return [
        DemoTargetSpec(
            id="kepler-10",
            name="Kepler-10",
            catalog_id="KIC 11904151",
            mission="Kepler",
            quarter="Quarter 3",
            quarter_short="Q3",
            coords="RA 19h 02m 43.1s · DEC +50° 14′ 28.7″",
            ra_deg=285.6794,
            dec_deg=50.2413,
            seed=11904151,
            summary="Ultra-short-period rocky candidate orbiting a G-type main-sequence star with a clean flat-bottomed box transit.",
            period=0.83749,
            t0=1.15,
            duration_hours=1.81,
            depth_ppm=152.0,
            is_eb=False,
            odd_depth_ppm=150.0,
            even_depth_ppm=154.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.19,
            gaia=GaiaDR3Info(
                sourceId="2132155017099178624",
                ruwe=1.02,
                parallaxMas=5.36,
                properMotionMasYr=42.8,
                crowding=0.99,
                status="verified",
                note="Single-star astrometric solution; no bright Gaia DR3 companion within 4″.",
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
            flares=[
                FlareEvent(
                    id="FLR-K10-01",
                    peakBtjd=1624.8,
                    durationMin=22,
                    amplitudePpm=620,
                    energyErg="1.8 × 10³³",
                    classification="Impulsive micro-flare",
                )
            ],
        ),
        DemoTargetSpec(
            id="trappist-1e",
            name="TRAPPIST-1e",
            catalog_id="TIC 278892590",
            mission="TESS",
            quarter="Sector 26",
            quarter_short="S26",
            coords="RA 23h 06m 29.3s · DEC −05° 02′ 28.6″",
            ra_deg=346.622,
            dec_deg=-5.041,
            seed=27889259,
            summary="Temperate Earth-sized candidate orbiting an M8V ultra-cool dwarf within the conservative habitable zone.",
            period=6.09962,
            t0=2.3,
            duration_hours=0.96,
            depth_ppm=4900.0,
            is_eb=False,
            odd_depth_ppm=4880.0,
            even_depth_ppm=4920.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.03,
            gaia=GaiaDR3Info(
                sourceId="2635476908753563008",
                ruwe=1.04,
                parallaxMas=80.45,
                properMotionMasYr=1016.2,
                crowding=0.97,
                status="verified",
                note="High-proper-motion M8V dwarf cleanly isolated in Gaia DR3 astrometry.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=2566,
                radiusSolar=0.119,
                massSolar=0.089,
                logG=5.24,
                metallicity=0.04,
                distanceLy=40.7,
                magnitude=18.8,
                hzInnerAu=0.022,
                hzOuterAu=0.055,
                semiMajorAu=0.029,
            ),
        ),
        DemoTargetSpec(
            id="toi-700-d",
            name="TOI-700 d",
            catalog_id="TIC 150428135",
            mission="TESS",
            quarter="Sector 14",
            quarter_short="S14",
            coords="RA 06h 28m 23.2s · DEC −65° 34′ 45.6″",
            ra_deg=97.0967,
            dec_deg=-65.5793,
            seed=150428135,
            summary="Habitable-zone terrestrial candidate orbiting a quiet M2V dwarf observed across multiple TESS sectors.",
            period=16.051,
            t0=4.2,
            duration_hours=3.12,
            depth_ppm=1060.0,
            is_eb=False,
            odd_depth_ppm=1050.0,
            even_depth_ppm=1070.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.04,
            gaia=GaiaDR3Info(
                sourceId="5284517766615492736",
                ruwe=0.99,
                parallaxMas=32.18,
                properMotionMasYr=91.4,
                crowding=0.98,
                status="verified",
                note="Clean Gaia DR3 single-star solution with low RUWE.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3480,
                radiusSolar=0.416,
                massSolar=0.415,
                logG=4.81,
                metallicity=-0.07,
                distanceLy=101.4,
                magnitude=13.1,
                hzInnerAu=0.19,
                hzOuterAu=0.58,
                semiMajorAu=0.163,
            ),
        ),
        DemoTargetSpec(
            id="kepler-186f",
            name="Kepler-186f",
            catalog_id="KIC 8120608",
            mission="Kepler",
            quarter="Quarter 10",
            quarter_short="Q10",
            coords="RA 19h 54m 36.7s · DEC +43° 57′ 18.1″",
            ra_deg=298.6529,
            dec_deg=43.955,
            seed=8120608,
            summary="Long-period habitable-zone terrestrial candidate around an M1V host star.",
            period=13.4,
            t0=3.1,
            duration_hours=4.02,
            depth_ppm=490.0,
            is_eb=False,
            odd_depth_ppm=485.0,
            even_depth_ppm=495.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.16,
            gaia=GaiaDR3Info(
                sourceId="2079060336386998400",
                ruwe=1.08,
                parallaxMas=5.61,
                properMotionMasYr=15.3,
                crowding=0.92,
                status="review",
                note="Faint neighboring Gaia source at 2.8″; aperture dilution check advised.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3755,
                radiusSolar=0.52,
                massSolar=0.54,
                logG=4.73,
                metallicity=-0.26,
                distanceLy=582.0,
                magnitude=14.6,
                hzInnerAu=0.22,
                hzOuterAu=0.40,
                semiMajorAu=0.39,
            ),
        ),
        DemoTargetSpec(
            id="kic-9651668",
            name="KIC 9651668",
            catalog_id="KIC 9651668",
            mission="Kepler",
            quarter="Quarter 6",
            quarter_short="Q6",
            coords="RA 19h 31m 05.4s · DEC +46° 22′ 11.0″",
            ra_deg=292.7725,
            dec_deg=46.3697,
            seed=9651668,
            summary="Likely eclipsing binary exhibiting V-shaped primary eclipses, odd/even depth asymmetry, and a clear secondary occultation.",
            period=1.92412,
            t0=0.95,
            duration_hours=2.65,
            depth_ppm=4200.0,
            is_eb=True,
            odd_depth_ppm=5200.0,
            even_depth_ppm=3200.0,
            secondary_depth_ppm=1950.0,
            centroid_offset_px=0.62,
            gaia=GaiaDR3Info(
                sourceId="2127584102348761216",
                ruwe=2.45,
                parallaxMas=1.82,
                properMotionMasYr=9.4,
                crowding=0.81,
                status="warn",
                note="Elevated RUWE (2.45) indicates likely unresolved stellar binary.",
            ),
            stellar=StellarContext(
                spectralType="F-type",
                teffK=6210,
                radiusSolar=1.34,
                massSolar=1.18,
                logG=4.22,
                metallicity=0.05,
                distanceLy=1790.0,
                magnitude=12.4,
                hzInnerAu=1.35,
                hzOuterAu=2.39,
                semiMajorAu=0.032,
            ),
        ),
        DemoTargetSpec(
            id="k2-18b",
            name="K2-18 b",
            catalog_id="EPIC 201912552",
            mission="K2",
            quarter="Campaign 5",
            quarter_short="C5",
            coords="RA 11h 30m 14.5s · DEC +07° 35′ 18.2″",
            ra_deg=172.5604,
            dec_deg=7.5884,
            seed=201912552,
            summary="Temperate sub-Neptune candidate in the habitable zone of a nearby M2.5V red dwarf.",
            period=8.24,
            t0=2.1,
            duration_hours=2.66,
            depth_ppm=2850.0,
            is_eb=False,
            odd_depth_ppm=2840.0,
            even_depth_ppm=2860.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.02,
            gaia=GaiaDR3Info(
                sourceId="3910747531814692736",
                ruwe=1.01,
                parallaxMas=26.25,
                properMotionMasYr=144.2,
                crowding=0.99,
                status="verified",
                note="Isolated M-dwarf in Gaia DR3 with consistent proper motion.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3457,
                radiusSolar=0.44,
                massSolar=0.495,
                logG=4.84,
                metallicity=0.12,
                distanceLy=124.2,
                magnitude=13.5,
                hzInnerAu=0.14,
                hzOuterAu=0.28,
                semiMajorAu=0.143,
            ),
        ),
        DemoTargetSpec(
            id="kepler-22b",
            name="Kepler-22 b",
            catalog_id="KIC 10593626",
            mission="Kepler",
            quarter="Quarter 14",
            quarter_short="Q14",
            coords="RA 19h 16m 52.2s · DEC +47° 53′ 04.0″",
            ra_deg=289.2175,
            dec_deg=47.8844,
            seed=10593626,
            summary="Super-Earth/mini-Neptune candidate orbiting a solar-type G5 star.",
            period=11.58,
            t0=2.7,
            duration_hours=3.6,
            depth_ppm=510.0,
            is_eb=False,
            odd_depth_ppm=505.0,
            even_depth_ppm=515.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.05,
            gaia=GaiaDR3Info(
                sourceId="2128816420739821056",
                ruwe=1.03,
                parallaxMas=5.12,
                properMotionMasYr=23.4,
                crowding=0.98,
                status="verified",
                note="Clean Gaia DR3 astrometry.",
            ),
            stellar=StellarContext(
                spectralType="G-type",
                teffK=5518,
                radiusSolar=0.98,
                massSolar=0.97,
                logG=4.44,
                metallicity=-0.29,
                distanceLy=638.0,
                magnitude=11.66,
                hzInnerAu=0.81,
                hzOuterAu=1.43,
                semiMajorAu=0.85,
            ),
        ),
        DemoTargetSpec(
            id="kepler-452b",
            name="Kepler-452 b",
            catalog_id="KIC 8311864",
            mission="Kepler",
            quarter="Quarter 10",
            quarter_short="Q10",
            coords="RA 19h 44m 00.9s · DEC +44° 16′ 39.2″",
            ra_deg=296.0037,
            dec_deg=44.2776,
            seed=8311864,
            summary="Super-Earth-sized candidate orbiting an older G2V solar analog.",
            period=9.42,
            t0=1.8,
            duration_hours=3.2,
            depth_ppm=240.0,
            is_eb=False,
            odd_depth_ppm=238.0,
            even_depth_ppm=242.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.09,
            gaia=GaiaDR3Info(
                sourceId="2079194446750213376",
                ruwe=1.07,
                parallaxMas=1.81,
                properMotionMasYr=11.1,
                crowding=0.95,
                status="verified",
                note="Nominal Gaia DR3 solution; faint field star outside 4″.",
            ),
            stellar=StellarContext(
                spectralType="G-type",
                teffK=5757,
                radiusSolar=1.11,
                massSolar=1.04,
                logG=4.32,
                metallicity=0.21,
                distanceLy=1799.0,
                magnitude=13.4,
                hzInnerAu=0.98,
                hzOuterAu=1.74,
                semiMajorAu=1.05,
            ),
        ),
        DemoTargetSpec(
            id="toi-1452-b",
            name="TOI-1452 b",
            catalog_id="TIC 420112589",
            mission="TESS",
            quarter="Sector 41",
            quarter_short="S41",
            coords="RA 19h 20m 41.7s · DEC +73° 11′ 43.2″",
            ra_deg=290.1738,
            dec_deg=73.1953,
            seed=420112589,
            summary="Super-Earth ocean-world candidate around a nearby M4V binary component.",
            period=11.062,
            t0=3.5,
            duration_hours=1.85,
            depth_ppm=3100.0,
            is_eb=False,
            odd_depth_ppm=3090.0,
            even_depth_ppm=3110.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.06,
            gaia=GaiaDR3Info(
                sourceId="2264839957381260928",
                ruwe=1.05,
                parallaxMas=32.74,
                properMotionMasYr=65.2,
                crowding=0.94,
                status="verified",
                note="Resolved visual binary in Gaia DR3 (separation 3.2″).",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3185,
                radiusSolar=0.275,
                massSolar=0.249,
                logG=4.95,
                metallicity=-0.07,
                distanceLy=99.6,
                magnitude=14.0,
                hzInnerAu=0.07,
                hzOuterAu=0.14,
                semiMajorAu=0.061,
            ),
        ),
        DemoTargetSpec(
            id="lhs-1140-b",
            name="LHS 1140 b",
            catalog_id="TIC 92226327",
            mission="TESS",
            quarter="Sector 26",
            quarter_short="S26",
            coords="RA 00h 44m 59.3s · DEC −15° 16′ 17.5″",
            ra_deg=11.2471,
            dec_deg=-15.2715,
            seed=92226327,
            summary="Temperate rocky-to-water-rich super-Earth candidate orbiting a quiet M4.5V star.",
            period=7.47,
            t0=1.9,
            duration_hours=2.12,
            depth_ppm=5200.0,
            is_eb=False,
            odd_depth_ppm=5180.0,
            even_depth_ppm=5220.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.02,
            gaia=GaiaDR3Info(
                sourceId="2371032916186181760",
                ruwe=1.00,
                parallaxMas=66.7,
                properMotionMasYr=666.1,
                crowding=0.99,
                status="verified",
                note="Clean single-star Gaia DR3 parallax.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3216,
                radiusSolar=0.214,
                massSolar=0.184,
                logG=5.04,
                metallicity=-0.15,
                distanceLy=48.9,
                magnitude=14.15,
                hzInnerAu=0.06,
                hzOuterAu=0.13,
                semiMajorAu=0.095,
            ),
        ),
        DemoTargetSpec(
            id="pi-mensae-c",
            name="Pi Mensae c",
            catalog_id="TIC 261136679",
            mission="TESS",
            quarter="Sector 14",
            quarter_short="S14",
            coords="RA 05h 37m 09.9s · DEC −80° 28′ 08.8″",
            ra_deg=84.2912,
            dec_deg=-80.4691,
            seed=261136679,
            summary="First TESS sub-Neptune candidate transiting a bright G0V solar-type star.",
            period=6.2679,
            t0=1.4,
            duration_hours=2.95,
            depth_ppm=285.0,
            is_eb=False,
            odd_depth_ppm=282.0,
            even_depth_ppm=288.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.04,
            gaia=GaiaDR3Info(
                sourceId="4623036865373793408",
                ruwe=0.98,
                parallaxMas=54.68,
                properMotionMasYr=1092.4,
                crowding=0.99,
                status="verified",
                note="Bright G0V star with exemplary Gaia DR3 astrometry.",
            ),
            stellar=StellarContext(
                spectralType="G-type",
                teffK=6037,
                radiusSolar=1.10,
                massSolar=1.09,
                logG=4.42,
                metallicity=0.08,
                distanceLy=59.6,
                magnitude=5.67,
                hzInnerAu=1.06,
                hzOuterAu=1.88,
                semiMajorAu=0.068,
            ),
        ),
        DemoTargetSpec(
            id="k2-138-b",
            name="K2-138 b",
            catalog_id="EPIC 245950175",
            mission="K2",
            quarter="Campaign 10",
            quarter_short="C10",
            coords="RA 23h 15m 47.8s · DEC −10° 50′ 58.9″",
            ra_deg=348.9491,
            dec_deg=-10.8497,
            seed=245950175,
            summary="Compact resonant-chain super-Earth candidate orbiting a K1V star.",
            period=2.3531,
            t0=0.85,
            duration_hours=1.9,
            depth_ppm=310.0,
            is_eb=False,
            odd_depth_ppm=306.0,
            even_depth_ppm=314.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.05,
            gaia=GaiaDR3Info(
                sourceId="2413596935442139520",
                ruwe=1.03,
                parallaxMas=4.94,
                properMotionMasYr=33.7,
                crowding=0.97,
                status="verified",
                note="Single K1V host verified in Gaia DR3.",
            ),
            stellar=StellarContext(
                spectralType="K-type",
                teffK=5378,
                radiusSolar=0.86,
                massSolar=0.93,
                logG=4.52,
                metallicity=0.16,
                distanceLy=660.0,
                magnitude=12.21,
                hzInnerAu=0.72,
                hzOuterAu=1.30,
                semiMajorAu=0.034,
            ),
        ),
        DemoTargetSpec(
            id="kic-10264202",
            name="KIC 10264202",
            catalog_id="KIC 10264202",
            mission="Kepler",
            quarter="Quarter 3",
            quarter_short="Q3",
            coords="RA 19h 09m 18.2s · DEC +47° 20′ 44.1″",
            ra_deg=287.3258,
            dec_deg=47.3456,
            seed=10264202,
            summary="Detached eclipsing binary false positive with deep V-shaped primary and secondary eclipses.",
            period=1.0351,
            t0=0.45,
            duration_hours=2.1,
            depth_ppm=6500.0,
            is_eb=True,
            odd_depth_ppm=7800.0,
            even_depth_ppm=5200.0,
            secondary_depth_ppm=3100.0,
            centroid_offset_px=0.58,
            gaia=GaiaDR3Info(
                sourceId="2130198812345001120",
                ruwe=2.91,
                parallaxMas=1.15,
                properMotionMasYr=6.8,
                crowding=0.78,
                status="warn",
                note="High Gaia DR3 RUWE (2.91) confirms binary motion.",
            ),
            stellar=StellarContext(
                spectralType="F-type",
                teffK=6480,
                radiusSolar=1.42,
                massSolar=1.25,
                logG=4.19,
                metallicity=-0.04,
                distanceLy=2830.0,
                magnitude=13.1,
                hzInnerAu=1.52,
                hzOuterAu=2.65,
                semiMajorAu=0.022,
            ),
        ),
        DemoTargetSpec(
            id="tic-388857263",
            name="TIC 388857263",
            catalog_id="TIC 388857263",
            mission="TESS",
            quarter="Sector 58",
            quarter_short="S58",
            coords="RA 08h 41m 12.6s · DEC −41° 19′ 02.4″",
            ra_deg=130.3025,
            dec_deg=-41.3173,
            seed=388857263,
            summary="Blended background eclipsing binary false positive exhibiting centroid shift and odd/even depth offset.",
            period=2.418,
            t0=0.9,
            duration_hours=2.8,
            depth_ppm=4800.0,
            is_eb=True,
            odd_depth_ppm=5900.0,
            even_depth_ppm=3700.0,
            secondary_depth_ppm=2100.0,
            centroid_offset_px=0.71,
            gaia=GaiaDR3Info(
                sourceId="5527100938123400128",
                ruwe=1.95,
                parallaxMas=2.04,
                properMotionMasYr=12.1,
                crowding=0.72,
                status="warn",
                note="Crowded TESS aperture with bright neighbor and RUWE 1.95.",
            ),
            stellar=StellarContext(
                spectralType="G-type",
                teffK=5890,
                radiusSolar=1.18,
                massSolar=1.05,
                logG=4.31,
                metallicity=0.02,
                distanceLy=1598.0,
                magnitude=11.8,
                hzInnerAu=1.06,
                hzOuterAu=1.86,
                semiMajorAu=0.036,
            ),
        ),
        DemoTargetSpec(
            id="toi-270-d",
            name="TOI-270 d",
            catalog_id="TIC 259377017",
            mission="TESS",
            quarter="Sector 41",
            quarter_short="S41",
            coords="RA 04h 33m 39.7s · DEC −51° 57′ 22.4″",
            ra_deg=68.4154,
            dec_deg=-51.9562,
            seed=259377017,
            summary="Temperate sub-Neptune candidate orbiting a quiet M3V red dwarf.",
            period=11.380,
            t0=2.5,
            duration_hours=2.14,
            depth_ppm=3250.0,
            is_eb=False,
            odd_depth_ppm=3230.0,
            even_depth_ppm=3270.0,
            secondary_depth_ppm=0.0,
            centroid_offset_px=0.03,
            gaia=GaiaDR3Info(
                sourceId="4781196115469953024",
                ruwe=1.01,
                parallaxMas=44.46,
                properMotionMasYr=281.5,
                crowding=0.98,
                status="verified",
                note="Clean Gaia DR3 astrometry; no bright blend inside TESS pixel.",
            ),
            stellar=StellarContext(
                spectralType="M-type",
                teffK=3506,
                radiusSolar=0.38,
                massSolar=0.386,
                logG=4.87,
                metallicity=-0.20,
                distanceLy=73.3,
                magnitude=12.6,
                hzInnerAu=0.14,
                hzOuterAu=0.28,
                semiMajorAu=0.073,
            ),
        ),
    ]


DEMO_TARGET_SPECS: list[DemoTargetSpec] = _make_demo_specs()


def resolve_target(
    query: str,
    mission: MissionName | None = None,
    quarter: str | None = None,
) -> ResolvedTarget:
    """Resolve user query (TIC/KIC/EPIC/star name) to normalized target metadata."""
    cleaned = query.strip()
    q_low = cleaned.lower()
    q_compact = re.sub(r"[\s_-]+", "", q_low)

    for spec in DEMO_TARGET_SPECS:
        cat_compact = re.sub(r"[\s_-]+", "", spec.catalog_id.lower())
        name_compact = re.sub(r"[\s_-]+", "", spec.name.lower())
        if q_low == spec.id or q_compact in {cat_compact, name_compact, spec.id.replace("-", "")}:
            chosen_mission = mission or spec.mission
            chosen_quarter = quarter or spec.quarter
            return ResolvedTarget(
                id=spec.id,
                name=spec.name,
                catalog_id=spec.catalog_id,
                mission=chosen_mission,
                quarter=chosen_quarter,
                quarter_short=_short_quarter(chosen_mission, chosen_quarter),
                ra_deg=spec.ra_deg,
                dec_deg=spec.dec_deg,
                coords=spec.coords,
                seed=spec.seed,
                summary=spec.summary,
                demo_spec=spec,
            )

    inferred_mission: MissionName
    if mission is not None:
        inferred_mission = mission
    elif q_low.startswith("kic") or q_low.startswith("kepler"):
        inferred_mission = "Kepler"
    elif q_low.startswith("epic") or q_low.startswith("k2"):
        inferred_mission = "K2"
    else:
        inferred_mission = "TESS"

    default_q, default_qs = _default_quarter(inferred_mission)
    chosen_quarter = quarter or default_q
    chosen_qs = _short_quarter(inferred_mission, chosen_quarter) if quarter else default_qs

    # Normalize catalog prefixes cleanly
    upper_q = cleaned.upper()
    if upper_q.startswith(("TIC ", "KIC ", "EPIC ")):
        catalog_id = re.sub(r"\s+", " ", upper_q)
        display_name = catalog_id
    elif re.fullmatch(r"\d{6,12}", cleaned):
        prefix = "KIC" if inferred_mission == "Kepler" else ("EPIC" if inferred_mission == "K2" else "TIC")
        catalog_id = f"{prefix} {cleaned}"
        display_name = catalog_id
    else:
        catalog_id = cleaned
        display_name = cleaned

    return ResolvedTarget(
        id=_slugify(catalog_id),
        name=display_name,
        catalog_id=catalog_id,
        mission=inferred_mission,
        quarter=chosen_quarter,
        quarter_short=chosen_qs,
    )
