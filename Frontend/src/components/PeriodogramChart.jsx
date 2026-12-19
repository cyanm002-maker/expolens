export function PeriodogramChart({ data, bestPeriod }) {
  const width = 680;
  const height = 220;
  const pad = { top: 18, right: 18, bottom: 38, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minP = data[0]?.period ?? 0;
  const maxP = data[data.length - 1]?.period ?? 1;

  const xScale = (p) => pad.left + ((p - minP) / (maxP - minP || 1)) * plotW;
  const yScale = (pw) => pad.top + (1 - pw) * plotH;

  const linePath = data
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xScale(pt.period).toFixed(2)} ${yScale(pt.power).toFixed(2)}`)
    .join(' ');

  const areaPath = `${linePath} L ${xScale(maxP).toFixed(2)} ${(pad.top + plotH).toFixed(2)} L ${xScale(minP).toFixed(2)} ${(pad.top + plotH).toFixed(2)} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img"
      aria-label="BLS Periodogram"
    >
      <rect
        x={pad.left}
        y={pad.top}
        width={plotW}
        height={plotH}
        rx={6}
        fill="#0a120f"
        stroke="#1a2923"
      />
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
        <g key={tick}>
          <line
            x1={pad.left}
            x2={pad.left + plotW}
            y1={yScale(tick)}
            y2={yScale(tick)}
            stroke="#16241f"
          />
          <text
            x={pad.left - 8}
            y={yScale(tick) + 4}
            textAnchor="end"
            fill="#698076"
            fontSize="10.5"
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
        stroke="#357058"
        strokeDasharray="4 4"
      />
      <path d={areaPath} fill="rgba(95, 219, 165, 0.12)" />
      <path d={linePath} fill="none" stroke="#9ef5cb" strokeWidth="1.8" />
      <circle
        cx={xScale(bestPeriod)}
        cy={yScale(0.98)}
        r="3.5"
        fill="#a3f7ce"
        stroke="#0a120f"
        strokeWidth="1.2"
      />
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const val = minP + frac * (maxP - minP);
        return (
          <text
            key={frac}
            x={pad.left + frac * plotW}
            y={pad.top + plotH + 18}
            textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
            fill="#698076"
            fontSize="10.5"
            fontFamily="JetBrains Mono, monospace"
          >
            {val >= 10 ? val.toFixed(1) : val.toFixed(2)} d
          </text>
        );
      })}
      <text
        x={pad.left + plotW / 2}
        y={height - 3}
        textAnchor="middle"
        fill="#7b9388"
        fontSize="11"
      >
        Trial period (days)
      </text>
    </svg>
  );
}
