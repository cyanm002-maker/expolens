import { useEffect, useMemo, useRef, useState } from "react";
import { IMAGES, PLANET_IMAGES } from "../data/images";
import type { StarSystem, SystemPlanet } from "../data/catalog";
import { clamp } from "../utils/random";
import { cn } from "../utils/cn";

const CX = 450;
const CY = 300;
const VIEW_W = 900;
const VIEW_H = 600;

export type OrreryView = "top" | "perspective";

function planetSize(radiusEarth: number) {
  return clamp(7.2 + Math.log2(Math.max(radiusEarth, 0.5)) * 3.6, 7, 24);
}

/** Approximate baked illumination direction of each source texture (degrees, screen space). */
const LIT_DEG: Record<string, number> = {
  "super-earth": -45,
  ocean: -100,
  "ice-giant": 178,
  "gas-giant": -62,
  "hot-jupiter": 2,
  rocky: -118,
};

function makeScale(system: StarSystem) {
  const aus = system.planets.map((p) => p.semiMajorAU);
  const minA = Math.min(...aus) * 0.85;
  const maxA = Math.max(...aus) * 1.25;
  const s0 = Math.sqrt(minA);
  const s1 = Math.sqrt(maxA);
  const minR = 108;
  const maxR = 278;
  return (a: number) => {
    const t = clamp((Math.sqrt(a) - s0) / (s1 - s0), 0, 1);
    return minR + (maxR - minR) * t;
  };
}

interface Body {
  planet: SystemPlanet;
  x: number;
  y: number;
  r: number;
  size: number;
  depth: number;
  litX: number;
  litY: number;
}

export function Orrery({
  system,
  selectedId,
  onSelect,
  view,
  showHz,
  showLabels,
  playing,
  speed,
  zoom,
  className,
}: {
  system: StarSystem;
  selectedId: string;
  onSelect: (id: string) => void;
  view: OrreryView;
  showHz: boolean;
  showLabels: boolean;
  playing: boolean;
  speed: number;
  zoom: number;
  className?: string;
}) {
  const scale = useMemo(() => makeScale(system), [system]);
  const starR = clamp(15 + Math.sqrt(system.radiusSun) * 24, 17, 36);

  const [hoverId, setHoverId] = useState<string | null>(null);
  const [, setFrame] = useState(0);

  const angles = useRef<number[]>(system.planets.map((p) => p.phase));
  const tilt = useRef(view === "perspective" ? 0.6 : 1);
  const zoomCur = useRef(zoom);
  const props = useRef({ view, playing, speed, zoom });
  props.current = { view, playing, speed, zoom };

  useEffect(() => {
    angles.current = system.planets.map((p) => p.phase);
  }, [system]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = performance.now();
    let lastPaint = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      const p = props.current;
      const targetTilt = p.view === "perspective" ? 0.6 : 1;
      const tPrev = tilt.current;
      const zPrev = zoomCur.current;
      tilt.current += (targetTilt - tilt.current) * Math.min(1, dt * 5.5);
      const targetZoom = p.zoom * (p.view === "perspective" ? 1.26 : 0.98);
      zoomCur.current += (targetZoom - zoomCur.current) * Math.min(1, dt * 7);
      const moving = p.playing && !reduce;
      if (moving) {
        angles.current = angles.current.map(
          (a, i) => a + dt * p.speed * ((Math.PI * 2) / (system.planets[i].periodDays * 2.1)),
        );
      }
      const settled =
        Math.abs(tilt.current - targetTilt) < 0.0015 && Math.abs(zoomCur.current - targetZoom) < 0.0015;
      if ((moving || !settled || Math.abs(tPrev - tilt.current) > 0.0001 || Math.abs(zPrev - zoomCur.current) > 0.0001) && now - lastPaint > 24) {
        lastPaint = now;
        setFrame((f) => (f + 1) % 100000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [system]);

  const t = tilt.current;
  const z = zoomCur.current;

  const bodies: Body[] = system.planets.map((p, i) => {
    const a = angles.current[i];
    const r = scale(p.semiMajorAU);
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r * t;
    const depth = Math.sin(a);
    const size = planetSize(p.radiusEarth) * (1 + depth * 0.035);
    const dx = CX - x;
    const dy = CY - y;
    const len = Math.hypot(dx, dy) || 1;
    return {
      planet: p,
      x,
      y,
      r,
      size,
      depth,
      litX: dx / len,
      litY: dy / len,
    };
  });

  const hovered = bodies.find((b) => b.planet.id === hoverId) ?? null;
  const hzIn = scale(system.hzInner);
  const hzOut = scale(system.hzOuter);

  const hzPath = useMemo(() => {
    const roY = hzOut * t;
    const riY = hzIn * t;
    return [
      `M ${CX - hzOut} ${CY}`,
      `A ${hzOut} ${roY} 0 1 0 ${CX + hzOut} ${CY}`,
      `A ${hzOut} ${roY} 0 1 0 ${CX - hzOut} ${CY}`,
      "Z",
      `M ${CX - hzIn} ${CY}`,
      `A ${hzIn} ${riY} 0 1 1 ${CX + hzIn} ${CY}`,
      `A ${hzIn} ${riY} 0 1 1 ${CX - hzIn} ${CY}`,
      "Z",
    ].join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hzIn, hzOut, t]);

  const back = bodies.filter((b) => b.depth < 0);
  const front = bodies.filter((b) => b.depth >= 0);

  const renderPlanet = (b: Body) => {
    const p = b.planet;
    const selected = p.id === selectedId;
    const img = PLANET_IMAGES[p.image];
    const shadeId = `shade-${system.id}-${p.id}`;
    return (
      <g
        key={p.id}
        onClick={() => onSelect(p.id)}
        onPointerEnter={() => setHoverId(p.id)}
        onPointerLeave={() => setHoverId(null)}
        style={{ cursor: "pointer" }}
        role="button"
        aria-label={`Select ${p.name}`}
      >
        <circle cx={b.x} cy={b.y} r={b.size + 14} fill="transparent" />
        {selected && (
          <>
            <circle cx={b.x} cy={b.y} r={b.size + 8} fill="none" stroke={p.color} strokeOpacity={0.55} strokeWidth={0.9} strokeDasharray="2 3" />
            <circle cx={b.x} cy={b.y} r={b.size + 13} fill="none" stroke={p.color} strokeOpacity={0.16} strokeWidth={0.7} />
          </>
        )}
        <g clipPath={`url(#pc-${system.id}-${p.id})`}>
          <image
            href={img}
            x={b.x - b.size}
            y={b.y - b.size}
            width={b.size * 2}
            height={b.size * 2}
            preserveAspectRatio="xMidYMid slice"
            transform={`rotate(${(Math.atan2(CY - b.y, CX - b.x) * 180) / Math.PI - (LIT_DEG[p.image] ?? 0)} ${b.x} ${b.y})`}
            style={{ filter: "brightness(1.55) saturate(1.06)" }}
          />
          <circle cx={b.x} cy={b.y} r={b.size} fill={`url(#${shadeId})`} />
        </g>
        <circle cx={b.x} cy={b.y} r={b.size} fill="none" stroke="rgba(214,236,246,0.22)" strokeWidth={0.7} />
        <circle cx={b.x} cy={b.y} r={b.size + 2.4} fill="none" stroke={p.color} strokeOpacity={0.18} strokeWidth={1} />
        {(showLabels || selected) && (() => {
          const ang = Math.atan2(b.y - CY, b.x - CX);
          const dirX = Math.cos(ang);
          const dirY = Math.sin(ang);
          const side = b.planet.id.charCodeAt(0) % 2 === 0 ? 1 : -1;
          const lx = b.x + dirX * (b.size + 11) - dirY * 11 * side;
          const ly = b.y + dirY * (b.size + 11) + dirX * 11 * side;
          const anchor = dirX >= 0 ? "start" : "end";
          return (
            <g pointerEvents="none">
              <line
                x1={b.x + dirX * (b.size + 1)}
                y1={b.y + dirY * (b.size + 1)}
                x2={lx}
                y2={ly}
                stroke={selected ? "rgba(116,227,207,0.55)" : "rgba(147,169,182,0.35)"}
                strokeWidth={0.7}
              />
              <text
                x={lx + dirX * 5}
                y={ly + 3}
                textAnchor={anchor}
                fontSize={11}
                fontFamily="JetBrains Mono, monospace"
                fill={selected ? "#e9f1f4" : "rgba(214,230,238,0.82)"}
                stroke="rgba(4,8,14,0.9)"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {p.name.replace(`${system.name} `, "")}
              </text>
              <text
                x={lx + dirX * 5}
                y={ly + 14}
                textAnchor={anchor}
                fontSize={7.5}
                fontFamily="JetBrains Mono, monospace"
                fill="rgba(116,140,154,0.95)"
                stroke="rgba(4,8,14,0.9)"
                strokeWidth={2.5}
                paintOrder="stroke"
              >
                {p.semiMajorAU.toFixed(3)} AU
              </text>
            </g>
          );
        })()}
      </g>
    );
  };

  const tooltip = hovered
    ? (() => {
        const w = 182;
        const h = 96;
        let x = hovered.x + hovered.size + 16;
        if (x + w > VIEW_W - 16) x = hovered.x - hovered.size - 16 - w;
        x = clamp(x, 12, VIEW_W - w - 12);
        const y = clamp(hovered.y - h / 2, 12, VIEW_H - h - 12);
        const p = hovered.planet;
        const rows: [string, string][] = [
          ["PERIOD", `${p.periodDays.toFixed(2)} d`],
          ["RADIUS", `${p.radiusEarth.toFixed(2)} R⊕`],
          ["TEQ", `${p.teqK} K`],
          ["HZ", p.hz === "inside" ? "INSIDE" : p.hz === "near" ? "EDGE" : "OUTSIDE"],
        ];
        return (
          <g pointerEvents="none">
            <rect x={x} y={y} width={w} height={h} rx={5} fill="rgba(4,12,19,0.97)" stroke="rgba(116,227,207,0.3)" />
            <text x={x + 12} y={y + 20} fontSize={12} fontFamily="Cormorant Garamond, serif" fill="#e9f1f4">
              {p.name}
            </text>
            <line x1={x + 12} x2={x + w - 12} y1={y + 28} y2={y + 28} stroke="rgba(26,46,61,1)" />
            {rows.map(([k, v], i) => (
              <g key={k}>
                <text x={x + 12} y={y + 44 + i * 14} fontSize={8} fontFamily="JetBrains Mono, monospace" fill="#617c8b">
                  {k}
                </text>
                <text x={x + w - 12} y={y + 44 + i * 14} textAnchor="end" fontSize={8.5} fontFamily="JetBrains Mono, monospace" fill={k === "HZ" ? "#74e3cf" : "#c9dae2"}>
                  {v}
                </text>
              </g>
            ))}
          </g>
        );
      })()
    : null;

  return (
    <div className={cn("relative w-full", className)}>
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="w-full select-none" role="img" aria-label={`${system.name} planetary system orrery`}>
        <defs>
          <radialGradient id="orrery-bg">
            <stop offset="0%" stopColor="rgba(20,44,58,0.55)" />
            <stop offset="55%" stopColor="rgba(7,17,26,0.2)" />
            <stop offset="100%" stopColor="rgba(4,8,14,0)" />
          </radialGradient>
          <radialGradient id="star-glow">
            <stop offset="0%" stopColor="rgba(255,214,150,0.34)" />
            <stop offset="35%" stopColor="rgba(233,169,77,0.16)" />
            <stop offset="100%" stopColor="rgba(233,169,77,0)" />
          </radialGradient>
          <radialGradient id="star-limb">
            <stop offset="0%" stopColor="rgba(255,255,255,0.06)" />
            <stop offset="52%" stopColor="rgba(0,0,0,0)" />
            <stop offset="86%" stopColor="rgba(74,28,4,0.24)" />
            <stop offset="100%" stopColor="rgba(12,5,2,0.72)" />
          </radialGradient>
          <linearGradient id="hz-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(116,227,207,0.14)" />
            <stop offset="100%" stopColor="rgba(116,227,207,0.06)" />
          </linearGradient>
          <clipPath id={`star-clip-${system.id}`}>
            <circle cx={CX} cy={CY} r={starR} />
          </clipPath>
          {bodies.map((b) => (
            <clipPath key={b.planet.id} id={`pc-${system.id}-${b.planet.id}`}>
              <circle cx={b.x} cy={b.y} r={b.size} />
            </clipPath>
          ))}
          {bodies.map((b) => (
            <radialGradient
              key={b.planet.id}
              id={`shade-${system.id}-${b.planet.id}`}
              cx={0.5}
              cy={0.5}
              r={0.52}
            >
              <stop offset="0%" stopColor="rgba(2,6,10,0)" />
              <stop offset="62%" stopColor="rgba(2,6,10,0)" />
              <stop offset="100%" stopColor="rgba(2,6,10,0.4)" />
            </radialGradient>
          ))}
        </defs>

        <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="url(#orrery-bg)" />

        {/* instrument grid */}
        <g opacity={0.5}>
          {[0, 1, 2, 3].map((i) => (
            <line key={i} x1={CX - 320 + i * 213} y1={30} x2={CX - 320 + i * 213} y2={VIEW_H - 30} stroke="rgba(147,169,182,0.05)" />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <line key={`h${i}`} x1={60} y1={90 + i * 130} x2={VIEW_W - 60} y2={90 + i * 130} stroke="rgba(147,169,182,0.05)" />
          ))}
        </g>

        <g transform={`translate(${CX} ${CY}) scale(${z}) translate(${-CX} ${-CY})`}>
          {/* habitable zone */}
          {showHz && (
            <g>
              <path d={hzPath} fill="url(#hz-fill)" fillRule="evenodd" />
              <ellipse cx={CX} cy={CY} rx={hzOut} ry={hzOut * t} fill="none" stroke="rgba(116,227,207,0.5)" strokeWidth={0.9} strokeDasharray="5 5" />
              <ellipse cx={CX} cy={CY} rx={hzIn} ry={hzIn * t} fill="none" stroke="rgba(116,227,207,0.42)" strokeWidth={0.9} strokeDasharray="5 5" />
              <g>
                <line
                  x1={CX + Math.cos(-1.05) * hzOut}
                  y1={CY + Math.sin(-1.05) * hzOut * t}
                  x2={CX + Math.cos(-1.05) * (hzOut + 30)}
                  y2={CY + Math.sin(-1.05) * (hzOut + 30) * t}
                  stroke="rgba(116,227,207,0.4)"
                  strokeWidth={0.7}
                />
                <text
                  x={CX + Math.cos(-1.05) * (hzOut + 34)}
                  y={CY + Math.sin(-1.05) * (hzOut + 34) * t - 4}
                  fontSize={7.5}
                  stroke="rgba(4,8,14,0.9)"
                  strokeWidth={2.5}
                  paintOrder="stroke"
                  fontFamily="JetBrains Mono, monospace"
                  fill="rgba(116,227,207,0.8)"
                >
                  HZ OUTER {system.hzOuter.toFixed(2)} AU
                </text>
                <line
                  x1={CX + Math.cos(2.85) * hzIn}
                  y1={CY + Math.sin(2.85) * hzIn * t}
                  x2={CX + Math.cos(2.85) * (hzIn + 30)}
                  y2={CY + Math.sin(2.85) * (hzIn + 30) * t}
                  stroke="rgba(116,227,207,0.4)"
                  strokeWidth={0.7}
                />
                <text
                  x={CX + Math.cos(2.85) * (hzIn + 34)}
                  y={CY + Math.sin(2.85) * (hzIn + 34) * t - 4}
                  fontSize={7.5}
                  stroke="rgba(4,8,14,0.9)"
                  strokeWidth={2.5}
                  paintOrder="stroke"
                  fontFamily="JetBrains Mono, monospace"
                  fill="rgba(116,227,207,0.8)"
                >
                  HZ INNER {system.hzInner.toFixed(2)} AU
                </text>
              </g>
            </g>
          )}

          {/* orbits */}
          {bodies.map((b) => {
            const selected = b.planet.id === selectedId;
            const indicatorAngle = 0.7;
            const ix = CX + Math.cos(indicatorAngle) * b.r;
            const iy = CY + Math.sin(indicatorAngle) * b.r * t;
            const tangent = Math.atan2(Math.cos(indicatorAngle) * t, -Math.sin(indicatorAngle));
            return (
              <g key={b.planet.id}>
                <ellipse
                  cx={CX}
                  cy={CY}
                  rx={b.r}
                  ry={b.r * t}
                  fill="none"
                  stroke={selected ? b.planet.color : "rgba(147,169,182,0.2)"}
                  strokeOpacity={selected ? 0.9 : 1}
                  strokeWidth={selected ? 1.7 : 0.75}
                />
                {selected && (
                  <ellipse cx={CX} cy={CY} rx={b.r} ry={b.r * t} fill="none" stroke={b.planet.color} strokeOpacity={0.6} strokeWidth={2.6} strokeDasharray="2 10">
                    <animate attributeName="stroke-dashoffset" from="0" to="-48" dur="5s" repeatCount="indefinite" />
                  </ellipse>
                )}
                <g transform={`translate(${ix} ${iy}) rotate(${(tangent * 180) / Math.PI})`} opacity={selected ? 0.9 : 0.4}>
                  <path d="M -4 -3 L 1 0 L -4 3" fill="none" stroke={selected ? b.planet.color : "rgba(147,169,182,0.7)"} strokeWidth={0.9} />
                </g>
              </g>
            );
          })}

          {/* back planets */}
          {back.map(renderPlanet)}

          {/* star */}
          <g>
            <circle cx={CX} cy={CY} r={starR * 4.2} fill="url(#star-glow)" className="animate-breathe" style={{ transformOrigin: `${CX}px ${CY}px` }} />
            <circle cx={CX} cy={CY} r={starR + 9} fill="none" stroke="rgba(233,169,77,0.12)" strokeWidth={0.8} />
            <g clipPath={`url(#star-clip-${system.id})`}>
              <image href={IMAGES.starPhotosphere} x={CX - starR} y={CY - starR} width={starR * 2} height={starR * 2} preserveAspectRatio="xMidYMid slice" />
              <circle cx={CX} cy={CY} r={starR} fill="url(#star-limb)" />
            </g>
            <circle cx={CX} cy={CY} r={starR} fill="none" stroke="rgba(255,222,170,0.35)" strokeWidth={0.8} />
            <circle cx={CX} cy={CY} r={starR * 0.22} fill="rgba(255,246,224,0.18)" />
            <text x={CX} y={CY + starR + 18} textAnchor="middle" fontSize={8} fontFamily="JetBrains Mono, monospace" fill="rgba(233,169,77,0.75)">
              {system.name} · {system.spectral}
            </text>
          </g>

          {/* front planets */}
          {front.map(renderPlanet)}
        </g>

        {/* scale bar */}
        <g transform="translate(48 556)">
          <line x1={0} y1={0} x2={92} y2={0} stroke="rgba(147,169,182,0.5)" strokeWidth={0.8} />
          <line x1={0} y1={-4} x2={0} y2={4} stroke="rgba(147,169,182,0.5)" strokeWidth={0.8} />
          <line x1={92} y1={-4} x2={92} y2={4} stroke="rgba(147,169,182,0.5)" strokeWidth={0.8} />
          <text x={0} y={16} fontSize={7.5} fontFamily="JetBrains Mono, monospace" fill="rgba(97,124,139,1)">
            0.5 AU
          </text>
          <text x={92} y={16} textAnchor="end" fontSize={7.5} fontFamily="JetBrains Mono, monospace" fill="rgba(97,124,139,1)">
            SCHEMATIC RADIAL SCALE
          </text>
        </g>

        <g transform={`translate(${VIEW_W - 52} 556)`}>
          <text x={0} y={0} textAnchor="end" fontSize={7.5} fontFamily="JetBrains Mono, monospace" fill="rgba(97,124,139,1)">
            EPOCH J2000 · ICRF
          </text>
          <text x={0} y={13} textAnchor="end" fontSize={7.5} fontFamily="JetBrains Mono, monospace" fill="rgba(97,124,139,0.7)">
            {system.catalog}
          </text>
        </g>

        {tooltip}
      </svg>
    </div>
  );
}
