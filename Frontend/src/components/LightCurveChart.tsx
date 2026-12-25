import { useMemo, useRef, useState } from "react";
import { IconMinus, IconPlus, IconReset } from "./Icons";
import { cn } from "../utils/cn";

export interface LightCurvePoint {
  phase: number;
  flux: number;
  inTransit?: boolean;
}

export function LightCurveChart({
  cadences,
  bins,
  depthPpm,
  height = 290,
  compact = false,
  showControls = true,
}: {
  cadences: LightCurvePoint[];
  bins: LightCurvePoint[];
  depthPpm?: number;
  height?: number;
  compact?: boolean;
  showControls?: boolean;
}) {
  const [domain, setDomain] = useState<[number, number]>([-0.5, 0.5]);
  const [showRaw, setShowRaw] = useState(true);
  const [showBinned, setShowBinned] = useState(true);
  const [hovered, setHovered] = useState<LightCurvePoint | null>(null);
  const dragRef = useRef<{ startX: number; origDomain: [number, number] } | null>(null);

  const width = 760;
  const pad = compact
    ? { top: 14, right: 16, bottom: 26, left: 48 }
    : { top: 20, right: 22, bottom: 42, left: 58 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { yMin, yMax, yTicks } = useMemo(() => {
    const allFlux = [...cadences.map((p) => p.flux), ...bins.map((p) => p.flux)];
    const rawMin = Math.min(-120, ...allFlux);
    const rawMax = Math.max(60, ...allFlux);
    const step = Math.abs(rawMin) > 320 ? 120 : 80;
    const lo = Math.floor(rawMin / step) * step;
    const hi = Math.ceil(rawMax / step) * step;
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    return { yMin: lo, yMax: hi, yTicks: ticks };
  }, [cadences, bins]);

  const [xMin, xMax] = domain;
  const xSpan = xMax - xMin;
  const isZoomed = xSpan < 0.99;

  const xScale = (phase: number) => pad.left + ((phase - xMin) / xSpan) * plotW;
  const yScale = (flux: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, flux));
    return pad.top + ((yMax - clamped) / (yMax - yMin || 1)) * plotH;
  };

  const xTicks = useMemo(
    () => Array.from({ length: 5 }, (_, i) => xMin + (i / 4) * xSpan),
    [xMin, xSpan],
  );

  const visibleBins = useMemo(
    () => bins.filter((pt) => pt.phase >= xMin - 0.04 && pt.phase <= xMax + 0.04),
    [bins, xMin, xMax],
  );
  const visibleCadences = useMemo(
    () => cadences.filter((pt) => pt.phase >= xMin && pt.phase <= xMax),
    [cadences, xMin, xMax],
  );

  const linePath = visibleBins
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xScale(pt.phase).toFixed(2)} ${yScale(pt.flux).toFixed(2)}`)
    .join(" ");

  const zoomBy = (factor: number) => {
    const center = (xMin + xMax) / 2;
    const nextSpan = Math.max(0.14, Math.min(1, xSpan * factor));
    let lo = center - nextSpan / 2;
    let hi = center + nextSpan / 2;
    if (lo < -0.5) {
      lo = -0.5;
      hi = -0.5 + nextSpan;
    }
    if (hi > 0.5) {
      hi = 0.5;
      lo = 0.5 - nextSpan;
    }
    setDomain([Number(lo.toFixed(4)), Number(hi.toFixed(4))]);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (compact || !showControls) return;
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 0.8 : 1.25);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (compact || !isZoomed) return;
    dragRef.current = { startX: e.clientX, origDomain: domain };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const svgX = relX * width;

    if (dragRef.current) {
      const dxPx = e.clientX - dragRef.current.startX;
      const dxPhase = (dxPx / rect.width) * (width / plotW) * xSpan;
      const [origLo, origHi] = dragRef.current.origDomain;
      const span = origHi - origLo;
      let nextLo = origLo - dxPhase;
      let nextHi = origHi - dxPhase;
      if (nextLo < -0.5) {
        nextLo = -0.5;
        nextHi = -0.5 + span;
      }
      if (nextHi > 0.5) {
        nextHi = 0.5;
        nextLo = 0.5 - span;
      }
      setDomain([Number(nextLo.toFixed(4)), Number(nextHi.toFixed(4))]);
      return;
    }

    if (compact || svgX < pad.left || svgX > pad.left + plotW) {
      setHovered(null);
      return;
    }
    const targetPhase = xMin + ((svgX - pad.left) / plotW) * xSpan;
    let nearest: LightCurvePoint | null = null;
    let bestDist = Infinity;
    visibleBins.forEach((pt) => {
      const d = Math.abs(pt.phase - targetPhase);
      if (d < bestDist) {
        bestDist = d;
        nearest = pt;
      }
    });
    setHovered(nearest);
  };

  const bandStart = Math.max(xMin, -0.068);
  const bandEnd = Math.min(xMax, 0.068);
  const showBand = bandEnd > bandStart;
  const zeroY = yScale(0);
  const depthY = depthPpm ? yScale(-depthPpm) : null;
  const clipId = compact ? "lc-clip-compact" : "lc-clip-main";

  return (
    <div className="w-full">
      {!compact && showControls && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className={cn(
                "flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.12em] transition",
                showRaw
                  ? "border-ice/40 bg-ice/10 text-ice"
                  : "border-line bg-panel/40 text-dim hover:text-muted",
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-ice" />
              Raw cadences
            </button>
            <button
              type="button"
              onClick={() => setShowBinned((v) => !v)}
              className={cn(
                "flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.12em] transition",
                showBinned
                  ? "border-mint/40 bg-mint/10 text-mint"
                  : "border-line bg-panel/40 text-dim hover:text-muted",
              )}
            >
              <span className="h-0.5 w-3 bg-mint" />
              Binned curve
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => zoomBy(0.72)}
              title="Zoom in"
              aria-label="Zoom in light curve"
              className="grid h-7 w-7 place-items-center rounded-md border border-line bg-panel/40 text-muted transition hover:border-mint/40 hover:text-mint"
            >
              <IconPlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.38)}
              disabled={!isZoomed}
              title="Zoom out"
              aria-label="Zoom out light curve"
              className="grid h-7 w-7 place-items-center rounded-md border border-line bg-panel/40 text-muted transition hover:border-mint/40 hover:text-mint disabled:opacity-40"
            >
              <IconMinus className="h-3.5 w-3.5" />
            </button>
            {isZoomed && (
              <button
                type="button"
                onClick={() => setDomain([-0.5, 0.5])}
                title="Reset zoom"
                aria-label="Reset zoom"
                className="grid h-7 w-7 place-items-center rounded-md border border-line bg-panel/40 text-muted transition hover:border-mint/40 hover:text-mint"
              >
                <IconReset className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative w-full overflow-hidden rounded-lg border border-line/70 bg-void/55">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full"
          style={{
            cursor: isZoomed ? "grab" : compact ? "default" : "crosshair",
            touchAction: isZoomed ? "none" : "auto",
          }}
          role="img"
          aria-label="Phase-folded light curve showing relative flux in parts per million across orbital phase"
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerLeave={() => {
            dragRef.current = null;
            setHovered(null);
          }}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            fill="rgba(4, 8, 14, 0.65)"
            stroke="rgba(26, 46, 61, 0.9)"
            strokeWidth="1"
          />

          {showBand && (
            <rect
              x={xScale(bandStart)}
              y={pad.top + 1}
              width={Math.max(0, xScale(bandEnd) - xScale(bandStart))}
              height={plotH - 2}
              fill="rgba(116, 227, 207, 0.06)"
            />
          )}

          {yTicks.map((tick) => {
            const y = yScale(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  x2={pad.left + plotW}
                  y1={y}
                  y2={y}
                  stroke={tick === 0 ? "rgba(147,169,182,0.28)" : "rgba(147,169,182,0.09)"}
                  strokeDasharray={tick === 0 ? "4 4" : undefined}
                />
                <text
                  x={pad.left - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#617c8b"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {tick > 0 ? `+${tick}` : tick}
                </text>
              </g>
            );
          })}

          {xMin <= 0 && xMax >= 0 && (
            <line
              x1={xScale(0)}
              x2={xScale(0)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke="rgba(127, 182, 217, 0.35)"
              strokeDasharray="3 4"
            />
          )}

          {!compact && depthY !== null && xMin <= 0.12 && xMax >= -0.02 && (
            <g>
              <line x1={xScale(0.088)} x2={xScale(0.088)} y1={zeroY} y2={depthY} stroke="rgba(233,169,77,0.7)" />
              <line x1={xScale(0.088) - 4} x2={xScale(0.088) + 4} y1={zeroY} y2={zeroY} stroke="rgba(233,169,77,0.7)" />
              <line x1={xScale(0.088) - 4} x2={xScale(0.088) + 4} y1={depthY} y2={depthY} stroke="rgba(233,169,77,0.7)" />
              <text
                x={xScale(0.088) + 8}
                y={(zeroY + depthY) / 2 + 3}
                fill="#e9a94d"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                ΔF {depthPpm} ppm
              </text>
            </g>
          )}

          <g clipPath={`url(#${clipId})`}>
            {showRaw &&
              visibleCadences.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={xScale(pt.phase)}
                  cy={yScale(pt.flux)}
                  r={compact ? 1.5 : 1.9}
                  fill="#7fb6d9"
                  fillOpacity="0.34"
                />
              ))}

            {showBinned && visibleBins.length > 1 && (
              <>
                <path
                  d={linePath}
                  fill="none"
                  stroke="#74e3cf"
                  strokeWidth={compact ? 1.6 : 1.9}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {visibleBins.map((pt, idx) => {
                  const isHov = hovered && hovered.phase === pt.phase;
                  return (
                    <circle
                      key={idx}
                      cx={xScale(pt.phase)}
                      cy={yScale(pt.flux)}
                      r={isHov ? 4.8 : compact ? 1.9 : 2.5}
                      fill={isHov ? "#e9f1f4" : pt.inTransit ? "#74e3cf" : "#2f8c81"}
                      stroke={isHov ? "#74e3cf" : "#04080e"}
                      strokeWidth={isHov ? 2 : 0.8}
                    />
                  );
                })}
              </>
            )}

            {hovered && (
              <line
                x1={xScale(hovered.phase)}
                x2={xScale(hovered.phase)}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke="rgba(116, 227, 207, 0.35)"
              />
            )}
          </g>

          {xTicks.map((tick, idx) => (
            <text
              key={idx}
              x={xScale(tick)}
              y={pad.top + plotH + (compact ? 16 : 19)}
              textAnchor={idx === 0 ? "start" : idx === 4 ? "end" : "middle"}
              fill="#617c8b"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {tick.toFixed(2)}
            </text>
          ))}

          {!compact && (
            <>
              <text x={pad.left + plotW / 2} y={height - 6} textAnchor="middle" fill="#617c8b" fontSize="10" fontFamily="JetBrains Mono, monospace">
                ORBITAL PHASE (φ)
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
            </>
          )}
        </svg>

        {hovered && !compact && (
          <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-3 rounded-md border border-line bg-void/95 px-3 py-1.5 font-mono text-[10px] backdrop-blur-md">
            <span className="text-muted">
              φ {hovered.phase >= 0 ? `+${hovered.phase.toFixed(3)}` : hovered.phase.toFixed(3)}
            </span>
            <span className="text-mint">
              {hovered.flux > 0 ? `+${hovered.flux.toFixed(1)}` : hovered.flux.toFixed(1)} ppm
            </span>
            {hovered.inTransit && <span className="text-amber">IN-TRANSIT</span>}
          </div>
        )}
      </div>
    </div>
  );
}
