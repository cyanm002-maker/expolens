import { useState } from "react";

export interface PeriodogramPoint {
  period: number;
  power: number;
  isPeak?: boolean;
}

export function PeriodogramChart({
  data,
  bestPeriod,
}: {
  data: PeriodogramPoint[];
  bestPeriod: number;
}) {
  const [hovered, setHovered] = useState<PeriodogramPoint | null>(null);

  const width = 760;
  const height = 240;
  const pad = { top: 20, right: 22, bottom: 42, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minP = data[0]?.period ?? 0;
  const maxP = data[data.length - 1]?.period ?? 1;

  const xScale = (p: number) => pad.left + ((p - minP) / (maxP - minP || 1)) * plotW;
  const yScale = (pw: number) => pad.top + (1 - pw) * plotH;

  const linePath = data
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xScale(pt.period).toFixed(2)} ${yScale(pt.power).toFixed(2)}`)
    .join(" ");

  const areaPath = `${linePath} L ${xScale(maxP).toFixed(2)} ${(pad.top + plotH).toFixed(2)} L ${xScale(minP).toFixed(2)} ${(pad.top + plotH).toFixed(2)} Z`;

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    if (svgX < pad.left || svgX > pad.left + plotW) {
      setHovered(null);
      return;
    }
    const targetP = minP + ((svgX - pad.left) / plotW) * (maxP - minP);
    let best = data[0];
    let dist = Infinity;
    data.forEach((pt) => {
      const d = Math.abs(pt.period - targetP);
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
        aria-label="BLS Periodogram normalized power spectrum"
        onMouseMove={handleMove}
        onMouseLeave={() => setHovered(null)}
      >
        <defs>
          <linearGradient id="bls-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7fb6d9" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#7fb6d9" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="rgba(4, 8, 14, 0.65)"
          stroke="rgba(26, 46, 61, 0.9)"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yScale(tick)}
              y2={yScale(tick)}
              stroke="rgba(147,169,182,0.09)"
            />
            <text
              x={pad.left - 8}
              y={yScale(tick) + 3.5}
              textAnchor="end"
              fill="#617c8b"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick.toFixed(2)}
            </text>
          </g>
        ))}

        <line
          x1={xScale(bestPeriod)}
          x2={xScale(bestPeriod)}
          y1={pad.top}
          y2={pad.top + plotH}
          stroke="rgba(116, 227, 207, 0.45)"
          strokeDasharray="3 4"
        />
        <text
          x={Math.min(pad.left + plotW - 60, xScale(bestPeriod) + 8)}
          y={pad.top + 14}
          fill="#74e3cf"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          P = {bestPeriod} d
        </text>

        <path d={areaPath} fill="url(#bls-fill)" />
        <path d={linePath} fill="none" stroke="#7fb6d9" strokeWidth="1.75" />
        <circle
          cx={xScale(bestPeriod)}
          cy={yScale(0.98)}
          r="3.8"
          fill="#74e3cf"
          stroke="#04080e"
          strokeWidth="1.2"
        />

        {hovered && (
          <g>
            <line
              x1={xScale(hovered.period)}
              x2={xScale(hovered.period)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="rgba(233, 241, 244, 0.25)"
            />
            <circle
              cx={xScale(hovered.period)}
              cy={yScale(hovered.power)}
              r="3.5"
              fill="#e9f1f4"
              stroke="#7fb6d9"
              strokeWidth="1.5"
            />
          </g>
        )}

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const val = minP + frac * (maxP - minP);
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
              {val >= 10 ? val.toFixed(1) : val.toFixed(2)} d
            </text>
          );
        })}
        <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" fill="#617c8b" fontSize="10" fontFamily="JetBrains Mono, monospace">
          TRIAL ORBITAL PERIOD (DAYS)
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
          BLS POWER
        </text>
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-3 rounded-md border border-line bg-void/95 px-3 py-1.5 font-mono text-[10px] backdrop-blur-md">
          <span className="text-muted">P = {hovered.period} d</span>
          <span className="text-ice">Power {hovered.power.toFixed(3)}</span>
        </div>
      )}
    </div>
  );
}
