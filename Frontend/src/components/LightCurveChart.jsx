import { useState } from 'react';

export function LightCurveChart({
  cadences,
  bins,
  height = 250,
  compact = false,
}) {
  const [hovered, setHovered] = useState(null);

  const width = 680;
  const pad = compact
    ? { top: 14, right: 14, bottom: 26, left: 40 }
    : { top: 18, right: 18, bottom: 42, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMin = -240;
  const yMax = 80;
  const xMin = -0.5;
  const xMax = 0.5;

  const xScale = (phase) => pad.left + ((phase - xMin) / (xMax - xMin)) * plotW;
  const yScale = (flux) => {
    const clamped = Math.max(yMin, Math.min(yMax, flux));
    return pad.top + ((yMax - clamped) / (yMax - yMin)) * plotH;
  };

  const yTicks = [80, 0, -80, -160, -240];
  const xTicks = [-0.5, -0.25, 0, 0.25, 0.5];

  const linePath = bins
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xScale(pt.phase).toFixed(2)} ${yScale(pt.flux).toFixed(2)}`)
    .join(' ');

  const transitBandX = xScale(-0.068);
  const transitBandW = xScale(0.068) - transitBandX;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        role="img"
        aria-label="Phase-folded light curve showing relative flux in ppm across orbital phase"
        onMouseLeave={() => setHovered(null)}
      >
        {/* Outer plot border */}
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          rx={6}
          fill="#0a120f"
          stroke="#1a2923"
          strokeWidth="1"
        />

        {/* Shaded transit window centered at phi = 0 */}
        <rect
          x={transitBandX}
          y={pad.top + 1}
          width={transitBandW}
          height={plotH - 2}
          fill="rgba(95, 219, 165, 0.06)"
        />

        {/* Horizontal gridlines & y-axis labels */}
        {yTicks.map((tick) => {
          const y = yScale(tick);
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y}
                y2={y}
                stroke={tick === 0 ? '#243a31' : '#16241f'}
                strokeWidth="1"
              />
              <text
                x={pad.left - 10}
                y={y + 4}
                textAnchor="end"
                fill="#698076"
                fontSize={compact ? '10' : '11'}
                fontFamily="JetBrains Mono, monospace"
              >
                {tick > 0 ? `+${tick}` : tick}
              </text>
            </g>
          );
        })}

        {/* Vertical dashed line at phi = 0 */}
        <line
          x1={xScale(0)}
          x2={xScale(0)}
          y1={pad.top}
          y2={pad.top + plotH}
          stroke="#2d5b49"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* X-axis tick labels */}
        {xTicks.map((tick) => (
          <text
            key={tick}
            x={xScale(tick)}
            y={pad.top + plotH + (compact ? 17 : 20)}
            textAnchor={tick === -0.5 ? 'start' : tick === 0.5 ? 'end' : 'middle'}
            fill="#698076"
            fontSize={compact ? '10' : '11'}
            fontFamily="JetBrains Mono, monospace"
          >
            {tick.toFixed(2)}
          </text>
        ))}

        {!compact && (
          <text
            x={pad.left + plotW / 2}
            y={height - 4}
            textAnchor="middle"
            fill="#7b9388"
            fontSize="11.5"
            fontFamily="DM Sans, sans-serif"
          >
            Orbital phase
          </text>
        )}

        {/* Raw scattered cadence dots */}
        <g>
          {cadences.map((pt, idx) => (
            <circle
              key={idx}
              cx={xScale(pt.phase)}
              cy={yScale(pt.flux)}
              r={compact ? 1.55 : 1.9}
              fill="#5ec59a"
              fillOpacity="0.28"
            />
          ))}
        </g>

        {/* Binned profile line */}
        <path
          d={linePath}
          fill="none"
          stroke="#9ef5cb"
          strokeWidth={compact ? 1.6 : 1.9}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Binned profile markers */}
        {bins.map((pt, idx) => {
          const isHovered = hovered && hovered.idx === idx;
          return (
            <g key={idx}>
              <circle
                cx={xScale(pt.phase)}
                cy={yScale(pt.flux)}
                r={isHovered ? 5.2 : compact ? 2.1 : 2.8}
                fill={isHovered ? '#ffffff' : pt.inTransit ? '#a8f9d2' : '#7ae7b4'}
                stroke={isHovered ? '#5fdba5' : '#0b1411'}
                strokeWidth={isHovered ? 2 : 0.8}
              />
              {!compact && (
                <rect
                  x={xScale(pt.phase) - plotW / bins.length / 2}
                  y={pad.top}
                  width={plotW / bins.length}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHovered({ ...pt, idx })}
                />
              )}
            </g>
          );
        })}

        {/* Hover guide line */}
        {hovered && (
          <line
            x1={xScale(hovered.phase)}
            x2={xScale(hovered.phase)}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="rgba(163, 247, 206, 0.3)"
            strokeWidth="1"
          />
        )}
      </svg>

      {hovered && !compact && (
        <div
          className="mono"
          style={{
            position: 'absolute',
            top: 10,
            right: 18,
            padding: '0.35rem 0.65rem',
            borderRadius: 6,
            background: '#111e19',
            border: '1px solid #2b4a3e',
            fontSize: '0.72rem',
            color: '#d9ede3',
            pointerEvents: 'none',
            display: 'flex',
            gap: '0.75rem',
          }}
        >
          <span>φ {hovered.phase >= 0 ? `+${hovered.phase.toFixed(3)}` : hovered.phase.toFixed(3)}</span>
          <span style={{ color: 'var(--accent-primary)' }}>
            {hovered.flux > 0 ? `+${hovered.flux.toFixed(1)}` : hovered.flux.toFixed(1)} ppm
          </span>
        </div>
      )}
    </div>
  );
}
