import { useMemo, useState } from "react";

export interface ContinuousPoint {
  time: number;
  raw: number;
  detrended: number;
  flareId: string | null;
}

export interface TargetFlare {
  id: string;
  peakBtjd: number;
  durationMin: number;
  amplitudePpm: number;
  energyErg: string;
  classification: string;
}

export function FlareLightCurveChart({
  points,
  flares,
  mode = "detrended",
}: {
  points: ContinuousPoint[];
  flares: TargetFlare[];
  mode?: "detrended" | "raw";
}) {
  const [hovered, setHovered] = useState<ContinuousPoint | null>(null);

  const width = 760;
  const height = 260;
  const pad = { top: 20, right: 22, bottom: 42, left: 58 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minT = points[0]?.time ?? 1618;
  const maxT = points[points.length - 1]?.time ?? 1638;

  const { yMin, yMax, yTicks } = useMemo(() => {
    const vals = points.map((p) => p[mode]);
    const rawMin = Math.min(-250, ...vals);
    const rawMax = Math.max(400, ...vals);
    const step = rawMax - rawMin > 2200 ? 600 : rawMax - rawMin > 1200 ? 400 : 250;
    const lo = Math.floor(rawMin / step) * step;
    const hi = Math.ceil(rawMax / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    return { yMin: lo, yMax: hi, yTicks: ticks };
  }, [points, mode]);

  const xScale = (t: number) => pad.left + ((t - minT) / (maxT - minT || 1)) * plotW;
  const yScale = (v: number) => pad.top + ((yMax - v) / (yMax - yMin || 1)) * plotH;

  const path = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xScale(pt.time).toFixed(2)} ${yScale(pt[mode]).toFixed(2)}`)
    .join(" ");

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    if (svgX < pad.left || svgX > pad.left + plotW) {
      setHovered(null);
      return;
    }
    const targetT = minT + ((svgX - pad.left) / plotW) * (maxT - minT);
    let best = points[0];
    let dist = Infinity;
    points.forEach((pt) => {
      const d = Math.abs(pt.time - targetT);
      if (d < dist) {
        dist = d;
        best = pt;
      }
    });
    setHovered(best);
  };

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-line/70 bg-void/55">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full cursor-crosshair"
        role="img"
        aria-label="Continuous stellar flux light curve with detected flare events highlighted"
        onMouseMove={handleMove}
        onMouseLeave={() => setHovered(null)}
      >
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="rgba(4, 8, 14, 0.65)"
          stroke="rgba(26, 46, 61, 0.9)"
        />

        {yTicks.map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yScale(tick)}
              y2={yScale(tick)}
              stroke={tick === 0 ? "rgba(147,169,182,0.28)" : "rgba(147,169,182,0.09)"}
              strokeDasharray={tick === 0 ? "4 4" : undefined}
            />
            <text
              x={pad.left - 8}
              y={yScale(tick) + 3.5}
              textAnchor="end"
              fill="#617c8b"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick > 0 ? `+${tick}` : tick}
            </text>
          </g>
        ))}

        {flares.map((flare) => {
          const x = xScale(flare.peakBtjd);
          return (
            <g key={flare.id}>
              <rect
                x={Math.max(pad.left, x - 9)}
                y={pad.top + 1}
                width={18}
                height={plotH - 2}
                fill="rgba(233, 169, 77, 0.12)"
              />
              <line
                x1={x}
                x2={x}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="rgba(233, 169, 77, 0.48)"
                strokeDasharray="3 3"
              />
              <text
                x={x}
                y={pad.top - 6}
                textAnchor="middle"
                fill="#e9a94d"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {flare.id.split("-").pop()}
              </text>
            </g>
          );
        })}

        <path
          d={path}
          fill="none"
          stroke={mode === "raw" ? "#7fb6d9" : "#74e3cf"}
          strokeWidth="1.45"
          strokeLinejoin="round"
        />

        {points
          .filter((p) => p.flareId && p[mode] > 300)
          .map((p, idx) => (
            <circle key={idx} cx={xScale(p.time)} cy={yScale(p[mode])} r="2.2" fill="#e9a94d" />
          ))}

        {hovered && (
          <g>
            <line
              x1={xScale(hovered.time)}
              x2={xScale(hovered.time)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="rgba(233, 241, 244, 0.28)"
            />
            <circle
              cx={xScale(hovered.time)}
              cy={yScale(hovered[mode])}
              r="3.8"
              fill={hovered.flareId ? "#e9a94d" : "#e9f1f4"}
              stroke="#04080e"
              strokeWidth="1.4"
            />
          </g>
        )}

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const t = minT + frac * (maxT - minT);
          return (
            <text
              key={frac}
              x={pad.left + frac * plotW}
              y={pad.top + plotH + 19}
              textAnchor={frac === 0 ? "start" : frac === 1 ? "end" : "middle"}
              fill="#617c8b"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {t.toFixed(1)}
            </text>
          );
        })}

        <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" fill="#617c8b" fontSize="10" fontFamily="JetBrains Mono, monospace">
          OBSERVATION TIME (BTJD − 2457000)
        </text>
        <text
          x={14}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          fill="#617c8b"
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
          transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
        >
          FLUX (PPM)
        </text>
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-3 rounded-md border border-line bg-void/95 px-3 py-1.5 font-mono text-[10px] backdrop-blur-md">
          <span className="text-muted">BTJD {hovered.time.toFixed(2)}</span>
          <span className={hovered.flareId ? "text-amber" : mode === "raw" ? "text-ice" : "text-mint"}>
            {hovered[mode] > 0 ? `+${hovered[mode].toFixed(1)}` : hovered[mode].toFixed(1)} ppm
          </span>
          {hovered.flareId && <span className="text-amber">{hovered.flareId}</span>}
        </div>
      )}
    </div>
  );
}
