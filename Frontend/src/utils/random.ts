export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

export function fmt(n: number, digits = 0) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Deterministic light curve: flat baseline, stellar noise, optional transit dips. */
export function buildLightCurve(opts: {
  seed?: number;
  points?: number;
  transits?: { at: number; width: number; depth: number }[];
  baseline?: number;
  noise?: number;
  trend?: number;
}) {
  const {
    seed = 7,
    points = 220,
    transits = [{ at: 0.5, width: 0.035, depth: 0.012 }],
    baseline = 1,
    noise = 0.0032,
    trend = 0,
  } = opts;
  const rnd = mulberry32(seed);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < points; i++) {
    const x = i / (points - 1);
    let y = baseline + trend * (x - 0.5) + (rnd() - 0.5) * noise * 2;
    for (const t of transits) {
      const d = Math.abs(x - t.at) / t.width;
      if (d < 1) {
        const shape = Math.cos((d * Math.PI) / 2);
        y -= t.depth * Math.pow(shape, 1.6);
      }
    }
    out.push({ x, y });
  }
  return out;
}

/** Phased transit curve with a smooth model line. */
export function buildPhasedTransit(seed = 11, depth = 0.014) {
  const rnd = mulberry32(seed);
  const points = 160;
  const data: { x: number; y: number }[] = [];
  const model: { x: number; y: number }[] = [];
  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const phase = t * 2 - 1;
    const d = Math.abs(phase) / 0.42;
    const transit = d < 1 ? depth * Math.pow(Math.cos((d * Math.PI) / 2), 1.5) : 0;
    data.push({ x: t, y: 1 - transit + (rnd() - 0.5) * 0.0042 });
    model.push({ x: t, y: 1 - transit });
  }
  return { data, model };
}

/** Flare series: quiescent noise plus sharp asymmetric spikes. */
export function buildFlareSeries(seed = 3, points = 260) {
  const rnd = mulberry32(seed);
  const flares = [
    { at: 0.13, amp: 0.34, w: 0.006 },
    { at: 0.29, amp: 0.18, w: 0.004 },
    { at: 0.47, amp: 0.52, w: 0.005 },
    { at: 0.63, amp: 0.24, w: 0.0035 },
    { at: 0.78, amp: 0.88, w: 0.0045 },
    { at: 0.9, amp: 0.3, w: 0.003 },
  ];
  const series: { x: number; y: number }[] = [];
  for (let i = 0; i < points; i++) {
    const x = i / (points - 1);
    let y = 0.1 + (rnd() - 0.5) * 0.055 + Math.sin(x * 26) * 0.012;
    for (const f of flares) {
      const d = (x - f.at) / f.w;
      if (d > -2 && d < 6) {
        y += f.amp * Math.exp(-Math.pow(Math.max(d, 0) * 1.25, 2)) * (d < 0 ? Math.exp(d * 1.6) : 1);
      }
    }
    series.push({ x, y: Math.max(0, y) });
  }
  return { series, flares };
}
