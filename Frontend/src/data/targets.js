// Deterministic simulated catalog & light curve math for ExoLens frontend demo.
// No backend required — replace these helpers with API calls when integrating backend.

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const MISSIONS = {
  Kepler: ['Quarter 3', 'Quarter 6', 'Quarter 10', 'Quarter 14'],
  TESS: ['Sector 14', 'Sector 26', 'Sector 41', 'Sector 58'],
  K2: ['Campaign 5', 'Campaign 10', 'Campaign 14'],
};

export const TARGETS = [
  {
    id: 'kepler-10',
    name: 'Kepler-10',
    catalogId: 'KIC 11904151',
    mission: 'Kepler',
    quarter: 'Quarter 3',
    quarterShort: 'Q3',
    status: 'review',
    statusLabel: 'NEEDS REVIEW',
    classification: 'Planet candidate',
    confidence: 97,
    ebProb: 1.4,
    otherProb: 1.6,
    period: 0.83749,
    periodErr: 0.00002,
    depthPpm: 152,
    depthErr: 11,
    durationHours: 1.81,
    durationErr: 0.08,
    radiusEarth: 1.43,
    radiusErr: 0.08,
    eqTempK: 2165,
    eqTempErr: 90,
    snr: 18.4,
    coords: 'RA 19h 02m 43.1s · DEC +50° 14′ 28.7″',
    seed: 11904151,
    summary:
      'Ultra-short-period rocky candidate orbiting a G-type main-sequence star with a clean flat-bottomed box transit.',
    stellar: {
      spectralType: 'G-type',
      teffK: 5708,
      radiusSolar: 1.06,
      massSolar: 0.91,
      logG: 4.34,
      metallicity: -0.15,
      distanceLy: 608,
      magnitude: 10.96,
      hzInnerAu: 0.88,
      hzOuterAu: 1.56,
      semiMajorAu: 0.017,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'No significant occultation detected at φ = 0.50 (σ = 0.6).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 149 ppm vs Even: 155 ppm (Δ = 0.4σ, consistent).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Pixel centroid shift',
        detail: 'Minor 0.19 px offset during ingress; verify nearby blend.',
        status: 'review',
        label: 'REVIEW',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Flat-bottomed box shape favors planetary body over grazing EB.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Epoch & period stability',
        detail: 'Residuals remain within ±1.2 min across Q3 cadences.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 18.4 exceeds minimum vetting cutoff (7.1).',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
  {
    id: 'trappist-1e',
    name: 'TRAPPIST-1e',
    catalogId: 'TIC 278892590',
    mission: 'TESS',
    quarter: 'Sector 26',
    quarterShort: 'S26',
    status: 'confirmed',
    statusLabel: 'CONFIRMED',
    classification: 'Planet candidate',
    confidence: 99,
    ebProb: 0.3,
    otherProb: 0.7,
    period: 6.09962,
    periodErr: 0.00014,
    depthPpm: 215,
    depthErr: 9,
    durationHours: 0.96,
    durationErr: 0.04,
    radiusEarth: 0.92,
    radiusErr: 0.04,
    eqTempK: 251,
    eqTempErr: 7,
    snr: 24.8,
    coords: 'RA 23h 06m 29.3s · DEC −05° 02′ 28.6″',
    seed: 27889259,
    summary:
      'Earth-sized temperate world positioned squarely in the habitable zone of an ultracool M8V dwarf.',
    stellar: {
      spectralType: 'M8V',
      teffK: 2566,
      radiusSolar: 0.12,
      massSolar: 0.09,
      logG: 5.21,
      metallicity: 0.04,
      distanceLy: 40.7,
      magnitude: 18.8,
      hzInnerAu: 0.023,
      hzOuterAu: 0.046,
      semiMajorAu: 0.029,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'No occultation signature above baseline noise floor.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 213 ppm vs Even: 217 ppm (Δ = 0.2σ).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Pixel centroid shift',
        detail: 'Centroid stationary within 0.04 px across all transits.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Strong limb-darkened U-profile consistent with r/R★ = 0.077.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Epoch & period stability',
        detail: 'Known TTV amplitude (< 4 min) accounted for in fold.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 24.8 strongly clears detection threshold.',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
  {
    id: 'toi-700-d',
    name: 'TOI-700 d',
    catalogId: 'TIC 150428135',
    mission: 'TESS',
    quarter: 'Sector 14',
    quarterShort: 'S14',
    status: 'confirmed',
    statusLabel: 'CONFIRMED',
    classification: 'Planet candidate',
    confidence: 94,
    ebProb: 2.1,
    otherProb: 3.9,
    period: 37.424,
    periodErr: 0.004,
    depthPpm: 168,
    depthErr: 14,
    durationHours: 3.12,
    durationErr: 0.16,
    radiusEarth: 1.19,
    radiusErr: 0.11,
    eqTempK: 269,
    eqTempErr: 12,
    snr: 14.1,
    coords: 'RA 06h 28m 23.2s · DEC −65° 34′ 45.6″',
    seed: 150428135,
    summary:
      'Long-period habitable-zone terrestrial planet around a quiet M2V dwarf monitored continuously by TESS.',
    stellar: {
      spectralType: 'M2V',
      teffK: 3480,
      radiusSolar: 0.42,
      massSolar: 0.42,
      logG: 4.81,
      metallicity: -0.07,
      distanceLy: 101.5,
      magnitude: 13.15,
      hzInnerAu: 0.125,
      hzOuterAu: 0.24,
      semiMajorAu: 0.163,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'No secondary dip detected in folded TESS photometry.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 171 ppm vs Even: 165 ppm (Δ = 0.3σ).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Pixel centroid shift',
        detail: 'Centroid displacement 0.08 px — well within aperture tolerance.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Consistent with low-impact-parameter rocky transit.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Epoch & period stability',
        detail: 'Low transit count in single sector; check Sectors 27–38.',
        status: 'review',
        label: 'REVIEW',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 14.1 exceeds minimum threshold (7.1).',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
  {
    id: 'kepler-186f',
    name: 'Kepler-186f',
    catalogId: 'KIC 8120608',
    mission: 'Kepler',
    quarter: 'Quarter 10',
    quarterShort: 'Q10',
    status: 'review',
    statusLabel: 'NEEDS REVIEW',
    classification: 'Planet candidate',
    confidence: 88,
    ebProb: 4.8,
    otherProb: 7.2,
    period: 129.944,
    periodErr: 0.013,
    depthPpm: 141,
    depthErr: 16,
    durationHours: 4.02,
    durationErr: 0.24,
    radiusEarth: 1.17,
    radiusErr: 0.08,
    eqTempK: 188,
    eqTempErr: 9,
    snr: 11.2,
    coords: 'RA 19h 54m 36.7s · DEC +43° 57′ 18.1″',
    seed: 8120608,
    summary:
      'Outer habitable-zone terrestrial candidate showing subtle baseline drift due to M1V stellar granulation.',
    stellar: {
      spectralType: 'M1V',
      teffK: 3755,
      radiusSolar: 0.52,
      massSolar: 0.54,
      logG: 4.74,
      metallicity: -0.26,
      distanceLy: 582,
      magnitude: 14.62,
      hzInnerAu: 0.23,
      hzOuterAu: 0.46,
      semiMajorAu: 0.432,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'No secondary dip above noise envelope.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 146 ppm vs Even: 136 ppm (Δ = 0.6σ).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Pixel centroid shift',
        detail: 'Faint background neighbor at 3.2″ warrants follow-up AO imaging.',
        status: 'review',
        label: 'REVIEW',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Shallow ingress slightly affected by long-cadence smearing.',
        status: 'review',
        label: 'REVIEW',
      },
      {
        name: 'Epoch & period stability',
        detail: 'Three full transits align within 1σ uncertainty.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 11.2 clears threshold with modest margin.',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
  {
    id: 'kic-9651668',
    name: 'KIC 9651668',
    catalogId: 'KIC 9651668',
    mission: 'Kepler',
    quarter: 'Quarter 6',
    quarterShort: 'Q6',
    status: 'warn',
    statusLabel: 'LIKELY EB',
    classification: 'Eclipsing binary',
    confidence: 79,
    ebProb: 79.0,
    otherProb: 6.4,
    period: 1.92412,
    periodErr: 0.00009,
    depthPpm: 196,
    depthErr: 13,
    durationHours: 2.65,
    durationErr: 0.11,
    radiusEarth: 6.8,
    radiusErr: 0.5,
    eqTempK: 1480,
    eqTempErr: 65,
    snr: 21.3,
    coords: 'RA 19h 31m 05.4s · DEC +46° 22′ 11.0″',
    seed: 9651668,
    summary:
      'V-shaped dip paired with alternating odd/even depths strongly indicative of a blended eclipsing binary.',
    stellar: {
      spectralType: 'F8V',
      teffK: 6180,
      radiusSolar: 1.24,
      massSolar: 1.12,
      logG: 4.29,
      metallicity: 0.08,
      distanceLy: 1420,
      magnitude: 12.44,
      hzInnerAu: 1.2,
      hzOuterAu: 2.15,
      semiMajorAu: 0.031,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'Weak occultation (38 ppm) detected near φ = 0.50.',
        status: 'fail',
        label: 'FAIL',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 218 ppm vs Even: 174 ppm (Δ = 3.1σ mismatch).',
        status: 'fail',
        label: 'FAIL',
      },
      {
        name: 'Pixel centroid shift',
        detail: '0.42 px shift toward nearby source during eclipse minimum.',
        status: 'warn',
        label: 'WARN',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Pronounced V-shaped ingress/egress suggests grazing binary.',
        status: 'fail',
        label: 'FAIL',
      },
      {
        name: 'Epoch & period stability',
        detail: 'Coherent periodic signal across Q6 baseline.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 21.3 (high signal, astrophysical false positive).',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
  {
    id: 'k2-18b',
    name: 'K2-18 b',
    catalogId: 'EPIC 201912552',
    mission: 'K2',
    quarter: 'Campaign 5',
    quarterShort: 'C5',
    status: 'confirmed',
    statusLabel: 'CONFIRMED',
    classification: 'Planet candidate',
    confidence: 96,
    ebProb: 1.1,
    otherProb: 2.9,
    period: 32.9396,
    periodErr: 0.0005,
    depthPpm: 178,
    depthErr: 12,
    durationHours: 2.66,
    durationErr: 0.09,
    radiusEarth: 2.61,
    radiusErr: 0.09,
    eqTempK: 265,
    eqTempErr: 11,
    snr: 19.6,
    coords: 'RA 11h 30m 14.5s · DEC +07° 35′ 18.2″',
    seed: 201912552,
    summary:
      'Temperate sub-Neptune in the habitable zone of an M2.5V star with clean symmetric transit morphology.',
    stellar: {
      spectralType: 'M2.5V',
      teffK: 3457,
      radiusSolar: 0.44,
      massSolar: 0.5,
      logG: 4.84,
      metallicity: 0.12,
      distanceLy: 124,
      magnitude: 13.5,
      hzInnerAu: 0.13,
      hzOuterAu: 0.25,
      semiMajorAu: 0.159,
    },
    vetting: [
      {
        name: 'Secondary eclipse test',
        detail: 'No secondary occultation detected.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Odd / even transit depth',
        detail: 'Odd: 176 ppm vs Even: 180 ppm (Δ = 0.2σ).',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Pixel centroid shift',
        detail: 'Stable within 0.06 px throughout transit window.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Transit morphology (U vs V)',
        detail: 'Symmetric U-profile matching sub-Neptune radius ratio.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Epoch & period stability',
        detail: 'All K2 C5 transits stack coherently.',
        status: 'pass',
        label: 'PASS',
      },
      {
        name: 'Detection SNR threshold',
        detail: 'BLS SNR = 19.6 clears cutoff comfortably.',
        status: 'pass',
        label: 'PASS',
      },
    ],
  },
];

// Transit box-model with soft limb-darkened ingress/egress.
function transitModel(phase, depth, halfWidth, isVShape = false) {
  const absP = Math.abs(phase);
  if (absP >= halfWidth) return 0;
  if (isVShape) {
    return -depth * (1 - absP / halfWidth);
  }
  const flatCore = halfWidth * 0.62;
  if (absP <= flatCore) return -depth;
  const edge = (absP - flatCore) / (halfWidth - flatCore);
  return -depth * (1 - edge * edge * (3 - 2 * edge));
}

// Generates scattered cadences + binned profile for a target & trial period.
// Changing trialPeriod away from target.period visibly smears / shifts the transit dip.
export function generateLightCurve(target, trialPeriod = target.period) {
  const rng = createRng(target.seed);
  const depth = target.depthPpm;
  const isVShape = target.status === 'warn';
  const halfWidth = 0.062;

  // Measure fractional period detuning so the curve smears realistically
  const relErr = Math.abs(trialPeriod - target.period) / target.period;
  const smearFactor = Math.min(1, relErr * 180); // ~0.5% offset heavily blurs the dip
  const phaseShift = ((trialPeriod - target.period) / target.period) * 65;

  const cadences = [];
  const count = 190;
  for (let i = 0; i < count; i += 1) {
    const basePhase = -0.495 + (i / (count - 1)) * 0.99;
    const jitter = (rng() - 0.5) * 0.01;
    const phase = Math.max(-0.5, Math.min(0.5, basePhase + jitter));
    const effPhase =
      phaseShift === 0
        ? phase
        : ((phase + phaseShift * ((i % 5) - 2) * 0.15 + 0.5) % 1) - 0.5;
    const noise = (rng() - 0.5) * 44 + (rng() - 0.5) * 38;
    const modelFlux =
      transitModel(effPhase, depth, halfWidth, isVShape) *
      (1 - smearFactor * 0.72);
    cadences.push({
      phase: Number(phase.toFixed(4)),
      flux: Number((modelFlux + noise).toFixed(1)),
    });
  }

  // Create ~37 evenly spaced phase bins like the reference screenshot
  const numBins = 37;
  const bins = [];
  for (let b = 0; b < numBins; b += 1) {
    const center = -0.48 + (b / (numBins - 1)) * 0.96;
    const halfBin = 0.018;
    const members = cadences.filter(
      (pt) => pt.phase >= center - halfBin && pt.phase <= center + halfBin
    );
    const meanFlux = members.length
      ? members.reduce((sum, pt) => sum + pt.flux, 0) / members.length
      : 0;
    const ideal =
      transitModel(center, depth, halfWidth, isVShape) *
      (1 - smearFactor * 0.78);
    // Blend bin mean lightly with ideal curve so the binned profile is crisp
    const blended =
      smearFactor > 0.25
        ? meanFlux * 0.75 + ideal * 0.25
        : ideal * 0.78 + meanFlux * 0.22;
    bins.push({
      phase: Number(center.toFixed(3)),
      flux: Number(blended.toFixed(1)),
      inTransit: Math.abs(center) < halfWidth * 0.85,
    });
  }

  return { cadences, bins, smearFactor };
}

export function generatePeriodogram(target) {
  const rng = createRng(target.seed + 77);
  const points = [];
  const p0 = target.period;
  const minP = Math.max(0.4, p0 * 0.45);
  const maxP = p0 * 1.85;
  const n = 90;

  for (let i = 0; i < n; i += 1) {
    const period = minP + (i / (n - 1)) * (maxP - minP);
    const dist = Math.abs(period - p0) / (p0 * 0.032);
    const harmonic = Math.abs(period - p0 * 0.5) / (p0 * 0.028);
    const peak = Math.exp(-dist * dist) * 0.92;
    const subPeak = Math.exp(-harmonic * harmonic) * 0.34;
    const floor = 0.05 + rng() * 0.085;
    points.push({
      period: Number(period.toFixed(4)),
      power: Number(Math.min(1, peak + subPeak + floor).toFixed(3)),
      isPeak: Math.abs(period - p0) < (maxP - minP) / n,
    });
  }

  return points;
}

export function getTargetByIdOrQuery(query) {
  const q = query.trim().toLowerCase();
  if (!q) return TARGETS[0];
  return (
    TARGETS.find(
      (t) =>
        t.id === q ||
        t.name.toLowerCase().includes(q) ||
        t.catalogId.toLowerCase().includes(q)
    ) || TARGETS[0]
  );
}
