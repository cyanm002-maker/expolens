import { useEffect, useMemo, useState } from "react";
import { Orrery, type OrreryView } from "../components/Orrery";
import { LightCurve } from "../components/Charts";
import { HZBadge, Reveal, ConfidenceMeter } from "../components/ui";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconEye,
  IconEyeOff,
  IconInfo,
  IconLayers,
  IconMinus,
  IconPause,
  IconPlay,
  IconPlus,
  IconReset,
} from "../components/Icons";
import { HZ_LABEL, SYSTEMS } from "../data/catalog";
import { PLANET_IMAGES } from "../data/images";
import { TARGETS } from "../data/targets";
import { buildPhasedTransit, mulberry32 } from "../utils/random";
import { navigate } from "../router";
import { cn } from "../utils/cn";

function Toggle({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] transition-all",
        active
          ? "border-mint/40 bg-mint/10 text-mint"
          : "border-line bg-panel/40 text-dim hover:border-line hover:text-muted",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

export default function Explorer({
  targets,
  onSelectTarget,
}: {
  targets?: any[];
  onSelectTarget?: (id: string) => void;
}) {
  const [systemId, setSystemId] = useState(SYSTEMS[0].id);
  const system = SYSTEMS.find((s) => s.id === systemId) ?? SYSTEMS[0];
  const defaultPlanet = useMemo(() => {
    const inside = system.planets.filter((p) => p.hz === "inside");
    const pool = inside.length ? inside : system.planets;
    return [...pool].sort((a, b) => a.radiusEarth - b.radiusEarth)[0];
  }, [system]);
  const [selectedId, setSelectedId] = useState(defaultPlanet.id);
  const [view, setView] = useState<OrreryView>("perspective");
  const [showHz, setShowHz] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setSelectedId(defaultPlanet.id);
    setZoom(1);
  }, [defaultPlanet.id]);

  const selected = system.planets.find((p) => p.id === selectedId) ?? system.planets[0];
  const phased = useMemo(() => {
    const seed = selected.id.charCodeAt(0) + system.id.length * 7;
    const depth = Math.min(0.026, Math.max(0.009, 0.008 + selected.radiusEarth * 0.0022));
    return buildPhasedTransit(seed, depth);
  }, [selected, system.id]);

  const rnd = useMemo(() => mulberry32(selected.id.charCodeAt(0) * 31 + system.id.length), [selected.id, system.id]);
  const eccentricity = (0.01 + rnd() * 0.09).toFixed(3);
  const insolation = Math.pow(selected.teqK / 278.5, 4).toFixed(2);
  const transitDepth = selected.transitDepthPpm ?? Math.round(Math.pow(selected.radiusEarth / 109, 2) * 1e6);

  const resetView = () => {
    setZoom(1);
    setView("perspective");
    setShowHz(true);
    setShowLabels(true);
    setSpeed(1);
    setPlaying(true);
  };

  const scrollToTransit = () => {
    document.getElementById("transit-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const openFullAnalysis = () => {
    const normalized = selected.name.toLowerCase().replace(/\s+/g, "");
    const pool = targets && targets.length > 0 ? targets : (TARGETS as any[]);
    const match = pool.find(
      (t: any) =>
        t.name.toLowerCase().replace(/\s+/g, "") === normalized ||
        t.name.toLowerCase().includes(system.name.toLowerCase()) ||
        t.catalogId.toLowerCase() === system.catalog.toLowerCase(),
    );
    if (match && onSelectTarget) {
      onSelectTarget(match.id);
    }
    navigate("analysis");
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-24 sm:px-8 lg:pt-28">
      {/* header */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="eyebrow mb-4 flex items-center gap-3">
            <span className="h-px w-7 bg-mint/50" /> Orbital mechanics · Live model
          </div>
          <h1 className="font-display text-[40px] leading-none text-ink sm:text-[52px]">Planetary Systems</h1>
          <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-muted">
            Inspect orbital architecture, habitable-zone boundaries and transit geometry for
            survey systems. Select any body to load its parameters and phased light curve.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SYSTEMS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSystemId(s.id)}
              className={cn(
                "rounded-md border px-3 py-2 text-left transition-all",
                s.id === systemId
                  ? "border-mint/40 bg-mint/[0.08]"
                  : "border-line bg-panel/40 hover:border-[#2b4a5e] hover:bg-panel-2/40",
              )}
            >
              <span className={cn("block text-[11.5px]", s.id === systemId ? "text-mint" : "text-muted")}>{s.name}</span>
              <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.12em] text-dim">
                {s.planets.length} planets · {s.spectral}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* controls */}
      <Reveal>
        <div className="panel mt-8 flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="seg">
              <button data-active={view === "top"} onClick={() => setView("top")}>
                Top-down
              </button>
              <button data-active={view === "perspective"} onClick={() => setView("perspective")}>
                Perspective
              </button>
            </div>
            <span className="mx-1 hidden h-5 w-px bg-line/70 sm:block" />
            <Toggle active={showHz} onClick={() => setShowHz((v) => !v)} icon={<IconLayers className="h-3.5 w-3.5" />} label="Habitable zone" />
            <Toggle
              active={showLabels}
              onClick={() => setShowLabels((v) => !v)}
              icon={showLabels ? <IconEye className="h-3.5 w-3.5" /> : <IconEyeOff className="h-3.5 w-3.5" />}
              label="Labels"
            />
            <button
              onClick={() => setPlaying((p) => !p)}
              className="flex items-center gap-1.5 rounded-md border border-line bg-panel/40 px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted transition hover:border-mint/40 hover:text-mint"
            >
              {playing ? <IconPause className="h-3.5 w-3.5" /> : <IconPlay className="h-3.5 w-3.5" />}
              {playing ? "Pause" : "Animate"}
            </button>
            <div className="flex items-center gap-2 rounded-md border border-line bg-panel/40 px-2.5 py-1.5">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-dim">Rate</span>
              <input
                type="range"
                min={0.25}
                max={6}
                step={0.25}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="h-1 w-20 cursor-pointer accent-mint"
                aria-label="Orbital animation speed"
              />
              <span className="w-7 font-mono text-[9px] tabular text-mint">{speed.toFixed(2)}×</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center overflow-hidden rounded-md border border-line bg-panel/40">
              <button onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} className="grid h-8 w-8 place-items-center text-muted transition hover:bg-white/[0.05] hover:text-mint" aria-label="Zoom out">
                <IconMinus className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 border-x border-line/70 py-1.5 text-center font-mono text-[9.5px] tabular text-muted">
                {Math.round(zoom * 100)}%
              </span>
              <button onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))} className="grid h-8 w-8 place-items-center text-muted transition hover:bg-white/[0.05] hover:text-mint" aria-label="Zoom in">
                <IconPlus className="h-3.5 w-3.5" />
              </button>
            </div>
            <button onClick={resetView} className="flex items-center gap-1.5 rounded-md border border-line bg-panel/40 px-2.5 py-2 font-mono text-[9px] uppercase tracking-[0.12em] text-muted transition hover:border-mint/40 hover:text-mint">
              <IconReset className="h-3.5 w-3.5" /> Reset view
            </button>
          </div>
        </div>
      </Reveal>

      {/* main */}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_356px]">
        <Reveal className="min-w-0">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-mint">
                  {system.name} system
                </span>
                <span className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-dim sm:inline">
                  {system.catalog} · {system.distanceLy} ly
                </span>
              </div>
              <div className="flex items-center gap-4 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                <span>Teff {system.teff} K</span>
                <span className="hidden sm:inline">R★ {system.radiusSun} R☉</span>
                <span className="text-mint/80">{view === "top" ? "Plan view" : "Oblique"}</span>
              </div>
            </div>
            <div className="relative bg-[radial-gradient(ellipse_at_50%_45%,rgba(16,38,50,0.55),rgba(4,8,14,0.2)_70%)]">
              <Orrery
                system={system}
                selectedId={selected.id}
                onSelect={setSelectedId}
                view={view}
                showHz={showHz}
                showLabels={showLabels}
                playing={playing}
                speed={speed}
                zoom={zoom}
              />
              <div className="pointer-events-none absolute left-4 top-4 hidden flex-col gap-1 sm:flex">
                <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-dim">Orbital plane</span>
                <span className="font-mono text-[9px] text-muted">
                  {view === "top" ? "i = 90.0° · face-on" : "i = 89.4° · oblique"}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line/60 px-4 py-3">
              {system.planets.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-2.5 py-1.5 transition-all",
                    p.id === selected.id
                      ? "border-mint/40 bg-mint/[0.08]"
                      : "border-line/80 bg-panel/40 hover:border-[#2b4a5e]",
                  )}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
                  <span className={cn("font-mono text-[9px] uppercase tracking-[0.1em]", p.id === selected.id ? "text-mint" : "text-muted")}>
                    {p.name.replace(`${system.name} `, "")}
                  </span>
                  <span className="font-mono text-[8.5px] text-dim">{p.semiMajorAU} AU</span>
                </button>
              ))}
              <span className="ml-auto hidden items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-dim md:flex">
                <span className="h-2 w-4 rounded-sm border border-dashed border-mint/50 bg-mint/10" /> Habitable zone
              </span>
            </div>
          </div>
        </Reveal>

        {/* detail panel */}
        <Reveal delay={80}>
          <div className="panel flex h-full flex-col overflow-hidden">
            <div className="relative h-[168px] shrink-0 overflow-hidden border-b border-line/60">
              <img src={PLANET_IMAGES[selected.image]} alt={selected.name} className="absolute inset-0 h-full w-full object-contain" />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_30%,rgba(4,8,14,0.85)_100%)]" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/95 to-transparent p-4">
                <div className="flex items-center gap-2">
                  <HZBadge status={selected.hz} />
                  <span className="badge border-line bg-white/[0.04] text-muted">{selected.disposition}</span>
                </div>
                <div className="mt-2 font-display text-[30px] leading-none text-ink">{selected.name}</div>
                <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">
                  {system.name} · {selected.discovery ?? "ExoLens survey"}
                </div>
              </div>
            </div>

            <div className="flex-1 p-4">
              <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                {[
                  { k: "Radius", v: `${selected.radiusEarth.toFixed(2)} R⊕` },
                  { k: "Orbital period", v: `${selected.periodDays.toFixed(2)} d` },
                  { k: "Semi-major axis", v: `${selected.semiMajorAU.toFixed(3)} AU` },
                  { k: "Equilibrium temp", v: `${selected.teqK} K` },
                  { k: "Transit depth", v: `${transitDepth.toLocaleString()} ppm` },
                  { k: "Insolation", v: `${insolation} S⊕` },
                ].map((s) => (
                  <div key={s.k}>
                    <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">{s.k}</div>
                    <div className="mt-1 font-mono text-[12px] text-ink">{s.v}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4 border-t border-line/60 pt-4">
                <div className="mb-1.5">
                  <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">Candidate confidence</span>
                </div>
                <ConfidenceMeter value={selected.disposition === "Confirmed" ? 0.94 : 0.58} className="[&_div]:w-full" />
              </div>

              <p className="mt-4 text-[12px] leading-relaxed text-muted">{selected.note}</p>

              <div className="mt-4 flex items-start gap-2 rounded-md border border-amber/20 bg-amber/[0.06] p-3">
                <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber/80" />
                <p className="text-[10.5px] leading-relaxed text-amber/80">
                  {HZ_LABEL[selected.hz]} status reflects instellation only. It is not evidence of
                  habitability, atmosphere or life.
                </p>
              </div>

              <div className="mt-4 flex flex-col gap-2">
                <button onClick={scrollToTransit} className="btn btn-primary w-full !py-2 text-[11.5px]">
                  Analyse transit <IconArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => navigate("catalog", { q: selected.name })}
                  className="btn btn-quiet w-full !py-2 text-[11.5px]"
                >
                  Open catalog entry <IconArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>

      {/* transit + parameters */}
      <div id="transit-panel" className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Reveal>
          <div className="panel p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[24px] text-ink">Phased transit light curve</h3>
                <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
                  {selected.name} · {selected.periodDays.toFixed(2)} d period · 42 epochs stacked
                </div>
              </div>
              <div className="flex items-center gap-4 font-mono text-[8.5px] uppercase tracking-[0.12em]">
                <span className="flex items-center gap-1.5 text-mint">
                  <span className="h-1.5 w-1.5 rounded-full bg-mint" /> Observed
                </span>
                <span className="flex items-center gap-1.5 text-amber">
                  <span className="h-px w-3 bg-amber" /> Model
                </span>
              </div>
            </div>
            <div className="mt-4">
              <LightCurve
                data={phased.data}
                model={phased.model}
                height={252}
                xLabel="Orbital phase"
                xFormat={(t) => (t * 2 - 1).toFixed(1)}
                yLabel="Relative flux"
                transitLabel="TRANSIT CENTRE"
                seed={9}
              />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line/60 pt-4 sm:grid-cols-4">
              {[
                { k: "Depth", v: `${(transitDepth / 1000).toFixed(2)} mmag` },
                { k: "Duration", v: `${(2.4 + selected.radiusEarth * 0.4).toFixed(1)} h` },
                { k: "SNR", v: (12 + selected.radiusEarth * 2.4).toFixed(1) },
                { k: "Impact param", v: "0.34" },
              ].map((s) => (
                <div key={s.k}>
                  <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">{s.k}</div>
                  <div className="mt-1 font-mono text-[11.5px] text-ink">{s.v}</div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>

        <Reveal delay={80}>
          <div className="panel flex flex-col p-5 sm:p-6">
            <h3 className="font-display text-[24px] text-ink">Orbital parameters</h3>
            <div className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
              {system.name} · fitted solution
            </div>
            <dl className="mt-4 divide-y divide-line/60">
              {[
                ["Semi-major axis", `${selected.semiMajorAU.toFixed(3)} AU`],
                ["Orbital period", `${selected.periodDays.toFixed(3)} d`],
                ["Eccentricity", eccentricity],
                ["Inclination", "89.42°"],
                ["Planet radius", `${selected.radiusEarth.toFixed(2)} R⊕`],
                ["Planet mass", selected.massEarth ? `${selected.massEarth.toFixed(2)} M⊕` : "—"],
                ["Equilibrium temp", `${selected.teqK} K`],
                ["HZ boundary", `${system.hzInner} – ${system.hzOuter} AU`],
                ["Discovery", selected.discovery ?? "ExoLens ML"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between py-2.5">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-dim">{k}</dt>
                  <dd className="font-mono text-[11px] text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <button onClick={openFullAnalysis} className="btn btn-quiet mt-4 w-full !py-2 text-[11px]">
              Run full system analysis <IconArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Reveal>
      </div>

      {/* caveat */}
      <Reveal delay={60}>
        <div className="mt-4 flex flex-col gap-3 rounded-[14px] border border-line bg-panel/50 p-5 sm:flex-row sm:items-center sm:p-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-mint/25 bg-mint/[0.07] text-mint">
            <IconInfo className="h-4 w-4" />
          </span>
          <div>
            <div className="text-[12.5px] text-ink">A note on habitability</div>
            <p className="mt-1 max-w-4xl text-[11.5px] leading-relaxed text-muted">
              Equilibrium temperatures assume zero Bond albedo and full heat redistribution.
              Residence inside the habitable zone indicates only that liquid surface water is
              physically possible under some atmospheric model. It is not evidence of
              habitability, an atmosphere, or life. All values shown are illustrative of
              published mission data.
            </p>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
