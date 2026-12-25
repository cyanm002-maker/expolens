export interface OddEvenPoint {
  phase: number;
  odd: number;
  even: number;
}

export function TransitComparisonChart({
  points,
  oddDepth,
  evenDepth,
}: {
  points: OddEvenPoint[];
  oddDepth: number;
  evenDepth: number;
}) {
  const width = 760;
  const height = 240;
  const pad = { top: 20, right: 22, bottom: 42, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minP = -0.22;
  const maxP = 0.22;
  const maxDepth = Math.max(oddDepth, evenDepth, 180);
  const yMax = 50;
  const yMin = -Math.ceil((maxDepth + 60) / 50) * 50;

  const xScale = (p: number) => pad.left + ((p - minP) / (maxP - minP)) * plotW;
  const yScale = (f: number) => pad.top + ((yMax - f) / (yMax - yMin)) * plotH;

  const oddPath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xScale(pt.phase).toFixed(2)} ${yScale(pt.odd).toFixed(2)}`)
    .join(" ");
  const evenPath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xScale(pt.phase).toFixed(2)} ${yScale(pt.even).toFixed(2)}`)
    .join(" ");

  const yTicks = [0, -Math.round(maxDepth / 2), -Math.round(maxDepth)];

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-line/70 bg-void/55">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label="Odd versus even transit depth comparison"
      >
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="rgba(4, 8, 14, 0.65)"
          stroke="rgba(26, 46, 61, 0.9)"
        />
        <rect
          x={xScale(-0.07)}
          y={pad.top + 1}
          width={xScale(0.07) - xScale(-0.07)}
          height={plotH - 2}
          fill="rgba(127, 182, 217, 0.06)"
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
              x={pad.left - 10}
              y={yScale(tick) + 3.5}
              textAnchor="end"
              fill="#617c8b"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick}
            </text>
          </g>
        ))}
        <line
          x1={xScale(0)}
          x2={xScale(0)}
          y1={pad.top}
          y2={pad.top + plotH}
          stroke="rgba(147, 169, 182, 0.22)"
          strokeDasharray="3 4"
        />
        <path d={oddPath} fill="none" stroke="#74e3cf" strokeWidth="1.95" />
        <path d={evenPath} fill="none" stroke="#7fb6d9" strokeWidth="1.85" strokeDasharray="5 3" />
        {[-0.2, -0.1, 0, 0.1, 0.2].map((tick) => (
          <text
            key={tick}
            x={xScale(tick)}
            y={pad.top + plotH + 19}
            textAnchor="middle"
            fill="#617c8b"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {tick.toFixed(2)}
          </text>
        ))}
        <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" fill="#617c8b" fontSize="10" fontFamily="JetBrains Mono, monospace">
          PHASE OFFSET FROM MID-TRANSIT (φ)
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
    </div>
  );
}
