import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "../utils/cn";
import { clamp } from "../utils/random";

interface Pt {
  x: number;
  y: number;
}

const AXIS = "rgba(147,169,182,0.28)";
const GRID = "rgba(147,169,182,0.09)";

export function ChartShell({
  children,
  className,
  height = 240,
}: {
  children: ReactNode;
  className?: string;
  height?: number;
}) {
  return (
    <div className={cn("relative w-full", className)} style={{ height }}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Light curve                                                         */
/* ------------------------------------------------------------------ */

export function LightCurve({
  data,
  model,
  height = 220,
  color = "#74e3cf",
  yMin,
  yMax,
  xLabel = "Time (days)",
  yLabel = "Relative flux",
  showDots = true,
  transitLabel,
  className,
  seed = 1,
  xFormat = (t: number) => (t * 30).toFixed(0),
}: {
  data: Pt[];
  model?: Pt[];
  height?: number;
  color?: string;
  yMin?: number;
  yMax?: number;
  xLabel?: string;
  yLabel?: string;
  showDots?: boolean;
  transitLabel?: string;
  className?: string;
  seed?: number;
  xFormat?: (t: number) => string;
}) {
  const W = 640;
  const H = height;
  const pad = { l: 46, r: 16, t: 16, b: 34 };
  const [hover, setHover] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 80);
    return () => clearTimeout(t);
  }, []);

  const { xScale, yScale, line, modelLine, area } = useMemo(() => {
    const ys = data.map((d) => d.y);
    const lo = yMin ?? Math.min(...ys) - 0.002;
    const hi = yMax ?? Math.max(...ys) + 0.002;
    const xs = (x: number) => pad.l + x * (W - pad.l - pad.r);
    const ysc = (y: number) => pad.t + (1 - (y - lo) / (hi - lo)) * (H - pad.t - pad.b);
    const toPath = (pts: Pt[]) =>
      pts.map((p, i) => `${i === 0 ? "M" : "L"}${xs(p.x).toFixed(2)},${ysc(p.y).toFixed(2)}`).join(" ");
    const dLine = toPath(data);
    const dArea = `${dLine} L${xs(data[data.length - 1].x)},${H - pad.b} L${xs(data[0].x)},${H - pad.b} Z`;
    return {
      xScale: xs,
      yScale: ysc,
      line: dLine,
      modelLine: model ? toPath(model) : "",
      area: dArea,
      lo,
      hi,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, model, yMin, yMax, H]);

  const gid = `lc-${seed}`;
  const yTicks = [0.25, 0.5, 0.75].map((t) => {
    const lo = yMin ?? Math.min(...data.map((d) => d.y)) - 0.002;
    const hi = yMax ?? Math.max(...data.map((d) => d.y)) + 0.002;
    return lo + (hi - lo) * t;
  });

  const handleMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const t = clamp((px - pad.l) / (W - pad.l - pad.r), 0, 1);
    let best = 0;
    let bestD = Infinity;
    data.forEach((d, i) => {
      const dist = Math.abs(d.x - t);
      if (dist < bestD) {
        bestD = dist;
        best = i;
      }
    });
    setHover(best);
  };

  const hoverPt = hover !== null ? data[hover] : null;

  return (
    <div className={cn("relative w-full min-w-0 max-w-full overflow-hidden", className)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full max-w-full"
        style={{ maxHeight: height }}
        onPointerMove={handleMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Stellar light curve"
      >
        <defs>
          <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.24" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${gid}-stroke`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="45%" stopColor={color} />
            <stop offset="100%" stopColor={color} stopOpacity="0.6" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={yScale(t)} y2={yScale(t)} stroke={GRID} strokeWidth={1} />
            <text x={pad.l - 8} y={yScale(t) + 3.5} textAnchor="end" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
              {t.toFixed(3)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke={AXIS} />

        <path d={area} fill={`url(#${gid}-fill)`} opacity={mounted ? 1 : 0} style={{ transition: "opacity 1.2s ease" }} />
        {modelLine && (
          <path d={modelLine} fill="none" stroke="rgba(233,169,77,0.85)" strokeWidth={1.4} strokeDasharray="4 4" />
        )}
        <path
          d={line}
          fill="none"
          stroke={`url(#${gid}-stroke)`}
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeDasharray={mounted ? undefined : 2200}
          strokeDashoffset={mounted ? 0 : 2200}
          style={{ transition: "stroke-dashoffset 1.8s cubic-bezier(0.22,1,0.36,1)" }}
        />
        {showDots &&
          data.map((d, i) =>
            i % Math.max(1, Math.floor(data.length / 70)) === 0 ? (
              <circle key={i} cx={xScale(d.x)} cy={yScale(d.y)} r={1.15} fill={color} opacity={0.55} />
            ) : null,
          )}

        {transitLabel && (
          <g>
            <line
              x1={xScale(data[Math.floor(data.length * 0.5)].x)}
              x2={xScale(data[Math.floor(data.length * 0.5)].x)}
              y1={pad.t}
              y2={H - pad.b}
              stroke="rgba(233,169,77,0.35)"
              strokeDasharray="2 4"
            />
            <text x={xScale(data[Math.floor(data.length * 0.5)].x) + 6} y={pad.t + 10} fill="#e9a94d" fontSize={9} fontFamily="JetBrains Mono, monospace">
              {transitLabel}
            </text>
          </g>
        )}

        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => (
          <text key={i} x={xScale(t)} y={H - pad.b + 16} textAnchor="middle" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
            {xFormat(t)}
          </text>
        ))}
        <text x={W - pad.r} y={H - 4} textAnchor="end" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
          {xLabel}
        </text>
        <text x={pad.l - 8} y={pad.t - 4} textAnchor="end" fill="#617c8b" fontSize={8.5} fontFamily="JetBrains Mono, monospace">
          {yLabel}
        </text>

        {hoverPt && (
          <g pointerEvents="none">
            <line x1={xScale(hoverPt.x)} x2={xScale(hoverPt.x)} y1={pad.t} y2={H - pad.b} stroke="rgba(116,227,207,0.4)" strokeDasharray="3 3" />
            <circle cx={xScale(hoverPt.x)} cy={yScale(hoverPt.y)} r={3} fill="#04121a" stroke={color} strokeWidth={1.4} />
            <g transform={`translate(${clamp(xScale(hoverPt.x) + 10, pad.l, W - 130)}, ${clamp(yScale(hoverPt.y) - 44, 4, H - 60)})`}>
              <rect width={118} height={38} rx={4} fill="rgba(5,14,21,0.94)" stroke="rgba(26,46,61,1)" />
              <text x={8} y={15} fill="#617c8b" fontSize={8} fontFamily="JetBrains Mono, monospace">
                T + {(hoverPt.x * 30).toFixed(2)} d
              </text>
              <text x={8} y={29} fill="#e9f1f4" fontSize={10} fontFamily="JetBrains Mono, monospace">
                {hoverPt.y.toFixed(5)} flux
              </text>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Flare chart                                                         */
/* ------------------------------------------------------------------ */

export function FlareChart({
  series,
  threshold = 0.3,
  height = 250,
  rangeLabel = "30 days",
  color = "#e9a94d",
  className,
}: {
  series: Pt[];
  threshold?: number;
  height?: number;
  rangeLabel?: string;
  color?: string;
  className?: string;
}) {
  const W = 700;
  const H = height;
  const pad = { l: 40, r: 14, t: 18, b: 32 };
  const [hover, setHover] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 100);
    return () => clearTimeout(t);
  }, []);

  const maxY = Math.max(...series.map((s) => s.y)) * 1.08;
  const xs = (x: number) => pad.l + x * (W - pad.l - pad.r);
  const ys = (y: number) => pad.t + (1 - y / maxY) * (H - pad.t - pad.b);
  const line = series.map((p, i) => `${i === 0 ? "M" : "L"}${xs(p.x).toFixed(2)},${ys(p.y).toFixed(2)}`).join(" ");
  const area = `${line} L${xs(1)},${H - pad.b} L${xs(0)},${H - pad.b} Z`;

  const handleMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const t = clamp((px - pad.l) / (W - pad.l - pad.r), 0, 1);
    setHover(Math.round(t * (series.length - 1)));
  };

  const hp = hover !== null ? series[hover] : null;

  return (
    <div className={cn("relative w-full min-w-0 max-w-full overflow-hidden", className)}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full max-w-full"
        style={{ maxHeight: height }}
        onPointerMove={handleMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Stellar flare activity chart"
      >
        <defs>
          <linearGradient id="flare-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.42" />
            <stop offset="60%" stopColor={color} stopOpacity="0.1" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="flare-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#cf7a45" />
            <stop offset="50%" stopColor={color} />
            <stop offset="100%" stopColor="#f0c78a" />
          </linearGradient>
          <clipPath id="flare-clip">
            <rect x={pad.l} y={0} width={mounted ? W : 0} height={H} style={{ transition: "width 1.6s cubic-bezier(0.22,1,0.36,1)" }} />
          </clipPath>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={ys(maxY * t)} y2={ys(maxY * t)} stroke={GRID} />
            <text x={pad.l - 8} y={ys(maxY * t) + 3.5} textAnchor="end" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
              {(maxY * t).toFixed(2)}
            </text>
          </g>
        ))}

        <line x1={pad.l} x2={W - pad.r} y1={ys(threshold)} y2={ys(threshold)} stroke="rgba(116,227,207,0.5)" strokeDasharray="4 5" />
        <text x={W - pad.r} y={ys(threshold) - 6} textAnchor="end" fill="#74e3cf" fontSize={8.5} fontFamily="JetBrains Mono, monospace">
          DETECTION THRESHOLD
        </text>

        <g clipPath="url(#flare-clip)">
          <path d={area} fill="url(#flare-fill)" />
          <path d={line} fill="none" stroke="url(#flare-line)" strokeWidth={1.6} strokeLinejoin="round" />
        </g>

        {series.map((p, i) =>
          p.y > threshold && (i === 0 || series[i - 1].y <= threshold) ? (
            <g key={i}>
              <circle cx={xs(p.x)} cy={ys(p.y)} r={2.6} fill="#04121a" stroke={color} strokeWidth={1.3} />
              <line x1={xs(p.x)} x2={xs(p.x)} y1={ys(p.y) - 4} y2={pad.t + 4} stroke="rgba(233,169,77,0.25)" strokeDasharray="2 4" />
            </g>
          ) : null,
        )}

        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke={AXIS} />
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map((t, i) => (
          <text key={i} x={xs(t)} y={H - pad.b + 16} textAnchor="middle" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
            {Math.round(t * 30)}
          </text>
        ))}
        <text x={W - pad.r} y={H - 4} textAnchor="end" fill="#617c8b" fontSize={9} fontFamily="JetBrains Mono, monospace">
          Time (days) · {rangeLabel}
        </text>

        {hp && (
          <g pointerEvents="none">
            <line x1={xs(hp.x)} x2={xs(hp.x)} y1={pad.t} y2={H - pad.b} stroke="rgba(233,169,77,0.45)" strokeDasharray="3 3" />
            <circle cx={xs(hp.x)} cy={ys(hp.y)} r={3} fill="#04121a" stroke={color} strokeWidth={1.4} />
            <g transform={`translate(${clamp(xs(hp.x) + 10, pad.l, W - 132)}, ${clamp(ys(hp.y) - 46, 4, H - 58)})`}>
              <rect width={122} height={40} rx={4} fill="rgba(5,14,21,0.95)" stroke="rgba(26,46,61,1)" />
              <text x={8} y={16} fill="#617c8b" fontSize={8} fontFamily="JetBrains Mono, monospace">
                DAY {(hp.x * 30).toFixed(1)}
              </text>
              <text x={8} y={30} fill="#e9f1f4" fontSize={10} fontFamily="JetBrains Mono, monospace">
                ΔF {hp.y.toFixed(3)}
              </text>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Donut                                                               */
/* ------------------------------------------------------------------ */

export function Donut({
  segments,
  centerLabel,
  centerValue,
  size = 168,
  className,
}: {
  segments: { label: string; value: number; color: string }[];
  centerLabel: string;
  centerValue: string;
  size?: number;
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 120);
    return () => clearTimeout(t);
  }, []);
  const total = segments.reduce((a, s) => a + s.value, 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className={cn("flex flex-col items-center gap-5 sm:flex-row sm:gap-6", className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="13" />
          {segments.map((s, i) => {
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={i}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth="13"
                strokeDasharray={`${Math.max(len - 3, 0)} ${c}`}
                strokeDashoffset={mounted ? -offset : c}
                style={{ transition: `stroke-dashoffset 1.1s cubic-bezier(0.22,1,0.36,1) ${i * 110}ms` }}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="font-display text-[26px] leading-none text-ink">{centerValue}</div>
          <div className="mt-1 font-mono text-[8px] uppercase tracking-[0.2em] text-dim">{centerLabel}</div>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        {segments.map((s) => (
          <div key={s.label} className="flex items-center gap-2 text-[11px] text-muted">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
            {s.label}
            <span className="ml-auto pl-3 font-mono text-[10px] text-dim">{s.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline + bars                                                    */
/* ------------------------------------------------------------------ */

export function Sparkline({
  values,
  color = "#74e3cf",
  height = 44,
  className,
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const W = 200;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * W,
    y: height - 4 - ((v - min) / (max - min || 1)) * (height - 8),
  }));
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className={cn("w-full", className)} style={{ height }} preserveAspectRatio="none">
      <path d={`${d} L${W},${height} L0,${height} Z`} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={2} fill={color} />
    </svg>
  );
}

export function ModelBars({
  rows,
  className,
}: {
  rows: { label: string; value: number; tone?: string }[];
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 150);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={cn("flex flex-col gap-3.5", className)}>
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{r.label}</span>
            <span className="font-mono text-[10px] tabular text-ink">{(r.value * 100).toFixed(1)}%</span>
          </div>
          <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full"
              style={{
                width: mounted ? `${r.value * 100}%` : 0,
                background: r.tone ?? "linear-gradient(90deg,#2f8c81,#74e3cf)",
                transition: "width 1.2s cubic-bezier(0.22,1,0.36,1)",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mini orrery (static, for cards)                                     */
/* ------------------------------------------------------------------ */

export function MiniOrrery({
  className,
  rings = [34, 50, 68, 86],
  hz = [56, 74],
  planets = [
    { ring: 0, angle: 0.6, color: "#d9a06a", r: 2.2 },
    { ring: 1, angle: 2.4, color: "#8fc7d8", r: 3 },
    { ring: 2, angle: 4.2, color: "#74e3cf", r: 2.6 },
    { ring: 3, angle: 5.4, color: "#e9a94d", r: 3.4 },
  ],
}: {
  className?: string;
  rings?: number[];
  hz?: [number, number];
  planets?: { ring: number; angle: number; color: string; r: number }[];
}) {
  const cx = 110;
  const cy = 110;
  const tilt = 0.44;
  return (
    <svg viewBox="0 0 220 220" className={cn("h-full w-full", className)}>
      <defs>
        <radialGradient id="mini-star">
          <stop offset="0%" stopColor="#fff6df" />
          <stop offset="45%" stopColor="#f5c877" />
          <stop offset="100%" stopColor="#d98a34" />
        </radialGradient>
        <radialGradient id="mini-glow">
          <stop offset="0%" stopColor="rgba(233,169,77,0.5)" />
          <stop offset="100%" stopColor="rgba(233,169,77,0)" />
        </radialGradient>
      </defs>
      {hz && (
        <g>
          <ellipse cx={cx} cy={cy} rx={hz[1]} ry={hz[1] * tilt} fill="rgba(116,227,207,0.07)" stroke="rgba(116,227,207,0.28)" strokeDasharray="3 4" strokeWidth={0.8} />
          <ellipse cx={cx} cy={cy} rx={hz[0]} ry={hz[0] * tilt} fill="rgba(4,8,14,0.55)" stroke="rgba(116,227,207,0.22)" strokeDasharray="3 4" strokeWidth={0.8} />
        </g>
      )}
      {rings.map((r, i) => (
        <ellipse key={i} cx={cx} cy={cy} rx={r} ry={r * tilt} fill="none" stroke="rgba(147,169,182,0.2)" strokeWidth={0.7} />
      ))}
      {planets.map((p, i) => {
        const rr = rings[p.ring];
        return (
          <circle key={i} cx={cx + Math.cos(p.angle) * rr} cy={cy + Math.sin(p.angle) * rr * tilt} r={p.r} fill={p.color} />
        );
      })}
      <circle cx={cx} cy={cy} r={26} fill="url(#mini-glow)" />
      <circle cx={cx} cy={cy} r={8} fill="url(#mini-star)" />
    </svg>
  );
}
