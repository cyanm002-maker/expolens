import { useMemo, useState } from "react";
import { HeroScene } from "../components/HeroScene";
import {
  ConfidenceMeter,
  CountUp,
  HZBadge,
  PlanetThumb,
  Reveal,
  SectionHeading,
} from "../components/ui";
import { FlareChart, LightCurve, MiniOrrery, Sparkline } from "../components/Charts";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconChart,
  IconCheck,
  IconFlare,
  IconGlobe,
  IconNasa,
  IconOrbit,
  IconShield,
  IconStar,
  IconTelescope,
  IconWave,
} from "../components/Icons";
import { CATALOG, HZ_LABEL, type CatalogEntry } from "../data/catalog";
import { PLANET_IMAGES } from "../data/images";
import { buildFlareSeries, buildPhasedTransit, mulberry32 } from "../utils/random";
import { navigate } from "../router";
import { cn } from "../utils/cn";

const FEATURES = [
  { icon: <IconNasa className="h-5 w-5" />, title: "NASA Data", sub: "Kepler · TESS · Gaia" },
  { icon: <IconOrbit className="h-5 w-5" />, title: "Exoplanet Catalog", sub: "6,412 candidates" },
  { icon: <IconChart className="h-5 w-5" />, title: "Research Tools", sub: "ML-powered analysis" },
  { icon: <IconGlobe className="h-5 w-5" />, title: "Global Research", sub: "For a deeper universe" },
];

const METRICS = [
  { value: 6412, label: "Confirmed candidates", suffix: "" },
  { value: 4102, label: "Planetary systems", suffix: "" },
  { value: 12480, label: "Observations tonight", suffix: "" },
  { value: 98.7, label: "Model confidence", suffix: "%", decimals: 1 },
];

function TransitMini() {
  const pts = useMemo(() => {
    const rnd = mulberry32(41);
    return Array.from({ length: 90 }, (_, i) => {
      const x = i / 89;
      const dip = Math.abs(x - 0.52) < 0.07 ? 16 * Math.cos(((x - 0.52) / 0.07) * (Math.PI / 2)) : 0;
      return { x: 14 + x * 292, y: 52 + (rnd() - 0.5) * 6 + dip };
    });
  }, []);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 320 110" className="h-full w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id="tm-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#74e3cf" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#74e3cf" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[28, 52, 76].map((y) => (
        <line key={y} x1={14} x2={306} y1={y} y2={y} stroke="rgba(147,169,182,0.1)" />
      ))}
      <path d={`${d} L306,100 L14,100 Z`} fill="url(#tm-fill)" />
      <path d={d} fill="none" stroke="#74e3cf" strokeWidth="1.4" strokeLinejoin="round" />
      <line x1={166} x2={166} y1={18} y2={96} stroke="rgba(233,169,77,0.35)" strokeDasharray="3 4" />
      <text x={172} y={26} fill="rgba(233,169,77,0.85)" fontSize="8" fontFamily="JetBrains Mono, monospace">
        TRANSIT
      </text>
    </svg>
  );
}

function FlareMini() {
  const values = useMemo(() => {
    const rnd = mulberry32(19);
    return Array.from({ length: 60 }, (_, i) => {
      const base = 0.2 + rnd() * 0.1;
      const spike = [12, 26, 41, 52].includes(i) ? 0.5 + rnd() * 0.4 : 0;
      return base + spike;
    });
  }, []);
  return <Sparkline values={values} color="#e9a94d" height={110} />;
}

export default function Home() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const flare = useMemo(
    () => buildFlareSeries(range === "7d" ? 8 : range === "90d" ? 21 : 3, range === "90d" ? 320 : 260),
    [range],
  );
  const phased = useMemo(() => buildPhasedTransit(5, 0.016), []);
  const featured = CATALOG[1];
  const recent = [CATALOG[0], CATALOG[2], CATALOG[3], CATALOG[9]];

  const flareCount = useMemo(() => {
    let c = 0;
    for (let i = 1; i < flare.series.length; i++) {
      if (flare.series[i].y > 0.3 && flare.series[i - 1].y <= 0.3) c++;
    }
    return c;
  }, [flare]);

  return (
    <div>
      {/* ---------------------------------------------------------------- */}
      {/* HERO                                                              */}
      {/* ---------------------------------------------------------------- */}
        <section className="relative mx-auto w-full max-w-[1440px] px-4 pb-14 pt-24 sm:px-8 sm:pt-28 lg:pb-20 lg:pt-32">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] lg:gap-14">
          <div className="page-enter">
            <div className="eyebrow mb-6 flex items-center gap-3">
              <span className="h-px w-8 bg-mint/60" />
              Explore · Analyse · Discover
            </div>
            <h1 className="font-display text-[40px] leading-[1.02] text-ink sm:text-[60px] lg:text-[64px] xl:text-[74px]">
              Discover the{" "}
              <em className="italic text-mint-soft">hidden worlds</em> beyond the stars.
            </h1>
            <p className="mt-6 max-w-[460px] text-[14.5px] leading-relaxed text-muted sm:text-[15px]">
              Transforming astronomical observations into scientifically validated planetary
              discoveries through intelligent signal analysis and machine learning.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => navigate("explorer")} className="btn btn-primary group">
                Begin Exploring
                <IconArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
              </button>
              <button onClick={() => navigate("analysis")} className="btn btn-ghost">
                View Research
              </button>
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-line/60 pt-5">
              {[
                { k: "Mission data", v: "Kepler · TESS · Gaia" },
                { k: "Analysis engine", v: "ExoNet v4.2" },
                { k: "Archive", v: "NASA Exoplanet" },
              ].map((item) => (
                <div key={item.k}>
                  <div className="font-mono text-[8.5px] uppercase tracking-[0.2em] text-dim">{item.k}</div>
                  <div className="mt-1 text-[11.5px] text-muted">{item.v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="page-enter" style={{ animationDelay: "120ms" }}>
            <HeroScene />
          </div>
        </div>

        {/* feature strip */}
        <Reveal delay={80}>
          <div className="panel mt-14 grid grid-cols-2 overflow-hidden lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <button
                key={f.title}
                onClick={() => navigate(i === 1 ? "catalog" : i === 2 ? "analysis" : i === 3 ? "portal" : "catalog")}
                className={cn(
                  "group flex flex-col items-start gap-2 border-line/60 p-3.5 text-left transition-colors hover:bg-white/[0.025] sm:flex-row sm:gap-3 sm:p-5",
                  i % 2 === 1 && "border-l",
                  i > 1 && "border-t lg:border-t-0",
                  i === 2 && "lg:border-l",
                  i === 3 && "lg:border-l",
                )}
              >
                <span className="mt-0.5 text-mint/70 transition-colors group-hover:text-mint">{f.icon}</span>
                <span>
                  <span className="block text-[12.5px] text-ink">{f.title}</span>
                  <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.12em] text-dim">
                    {f.sub}
                  </span>
                </span>
                <IconArrowUpRight className="ml-auto mt-1 h-3 w-3 text-dim opacity-0 transition group-hover:opacity-100" />
              </button>
            ))}
          </div>
        </Reveal>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* METRICS                                                          */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-y border-line/60 bg-void/40">
        <div className="mx-auto grid max-w-[1440px] grid-cols-2 divide-line/60 px-5 sm:px-8 lg:grid-cols-4 lg:divide-x">
          {METRICS.map((m, i) => (
            <div key={m.label} className={cn("py-8 pr-6", i > 1 && "border-t lg:border-t-0", i % 2 === 1 && "border-l pl-6 lg:pl-8", i === 2 && "lg:pl-8")}>
              <div className="font-display text-[38px] leading-none text-ink tabular">
                <CountUp to={m.value} decimals={m.decimals ?? 0} suffix={m.suffix} />
              </div>
              <div className="mt-2.5 font-mono text-[9px] uppercase tracking-[0.18em] text-dim">{m.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* CAPABILITIES                                                     */}
      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:py-24">
        <Reveal>
          <SectionHeading
            eyebrow="The observatory"
            title={
              <>
                Instruments for the <em className="italic text-mint-soft">patient</em> observer.
              </>
            }
            description="Every detection passes through signal validation, stellar-activity correction and independent classification before it enters the catalog."
            action={
              <button onClick={() => navigate("analysis")} className="btn btn-quiet">
                Explore the toolkit <IconArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
        </Reveal>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            {
              icon: <IconWave className="h-4 w-4" />,
              title: "Transit Photometry",
              body: "Phase-folded light curves with detrending, limb-darkening models and automatic transit-depth estimation.",
              visual: <TransitMini />,
              route: "analysis" as const,
              tag: "LIGHT CURVES",
            },
            {
              icon: <IconFlare className="h-4 w-4" />,
              title: "Stellar Flare Classification",
              body: "A gradient-boosted classifier separates genuine flares from instrumental systematics across nightly observations.",
              visual: <FlareMini />,
              route: "analysis" as const,
              tag: "FLARE EVENTS",
            },
            {
              icon: <IconGlobe className="h-4 w-4" />,
              title: "Habitability Screening",
              body: "Equilibrium temperature and instellation modelling against conservative and optimistic habitable-zone boundaries.",
              visual: (
                <div className="flex h-full items-center justify-center">
                  <MiniOrrery className="h-[150px] w-[150px]" />
                </div>
              ),
              route: "explorer" as const,
              tag: "HABITABLE ZONE",
            },
          ].map((card, i) => (
            <Reveal key={card.title} delay={i * 90}>
              <button
                onClick={() => navigate(card.route)}
                className="panel panel-hover group flex h-full w-full flex-col overflow-hidden text-left"
              >
                <div className="relative h-[140px] overflow-hidden border-b border-line/60 bg-void/40 px-4 py-3">
                  <div className="absolute left-4 top-3 font-mono text-[8px] uppercase tracking-[0.18em] text-dim">
                    {card.tag}
                  </div>
                  <div className="h-full pt-5">{card.visual}</div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2 text-mint/80">
                    {card.icon}
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em]">Tool {String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <h3 className="mt-3 font-display text-[24px] leading-tight text-ink">{card.title}</h3>
                  <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-muted">{card.body}</p>
                  <span className="mt-5 flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.16em] text-dim transition group-hover:text-mint">
                    Open instrument <IconArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-1" />
                  </span>
                </div>
              </button>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* LIVE ANALYSIS                                                    */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-y border-line/60 bg-gradient-to-b from-void/50 to-transparent">
        <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:py-24">
          <Reveal>
            <SectionHeading
              eyebrow="Live telemetry"
              title={
                <>
                  Tonight at the <em className="italic text-mint-soft">observatory</em>.
                </>
              }
              description="A live window into the analysis pipeline — flare activity, orbital configuration and the signals currently under review."
              action={
                <div className="seg">
                  {(["7d", "30d", "90d"] as const).map((r) => (
                    <button key={r} data-active={range === r} onClick={() => setRange(r)}>
                      {r}
                    </button>
                  ))}
                </div>
              }
            />
          </Reveal>

          <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <Reveal>
                <div className="panel p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="font-display text-[24px] text-ink">Stellar Flare Detection</h3>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
                        <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-mint">
                          Analysis complete
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-6">
                      {[
                        { k: "Observations", v: "12,480" },
                        { k: "Flares", v: String(flareCount) },
                        { k: "Confidence", v: "98.7%" },
                      ].map((s) => (
                        <div key={s.k}>
                          <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">{s.k}</div>
                          <div className="mt-1 font-display text-[22px] leading-none text-ink tabular">{s.v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-5">
                    <FlareChart series={flare.series} threshold={0.3} height={238} rangeLabel={range} />
                  </div>
                </div>
              </Reveal>

              <Reveal delay={80}>
                <div className="panel p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <IconShield className="h-4 w-4 text-amber" />
                    <h3 className="font-display text-[20px] text-ink">Key insights</h3>
                  </div>
                  <ul className="mt-4 grid gap-3 sm:grid-cols-3">
                    {[
                      "Flare activity is 37% higher than the 90-day baseline.",
                      "Possible transit detected for planet c at phase 0.42.",
                      "System shows a stable, near-circular orbital configuration.",
                    ].map((t) => (
                      <li key={t} className="flex items-start gap-2.5 rounded-md border border-line/70 bg-panel-2/30 p-3">
                        <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
                        <span className="text-[11.5px] leading-relaxed text-muted">{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <Reveal delay={60}>
                <div className="panel flex flex-col p-4 sm:p-6">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-display text-[24px] text-ink">Planetary System Overview</h3>
                      <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
                        TOI-700 · {`M2 V`} · 101.4 ly
                      </div>
                    </div>
                    <span className="badge border-line bg-white/[0.03] text-dim">Top-down</span>
                  </div>
                  <div className="relative mt-2 flex flex-1 items-center justify-center py-2">
                    <MiniOrrery className="h-[252px] w-[252px]" />
                    <span className="pointer-events-none absolute inset-x-6 bottom-2 text-center font-mono text-[8px] uppercase tracking-[0.16em] text-dim">
                      Habitable-zone annulus shown in teal
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line/60 pt-4">
                    {[
                      { c: "#e9a94d", l: "Host star" },
                      { c: "#d9a06a", l: "Planet b" },
                      { c: "#8fc7d8", l: "Planet c" },
                      { c: "#74e3cf", l: "Planet d" },
                    ].map((l) => (
                      <div key={l.l} className="flex items-center gap-2 text-[11px] text-muted">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: l.c }} />
                        {l.l}
                      </div>
                    ))}
                  </div>
                  <button onClick={() => navigate("explorer")} className="btn btn-ghost mt-4 w-full !py-2 text-[11.5px]">
                    Open interactive orrery <IconArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </Reveal>

              <Reveal delay={120}>
                <div className="panel p-5 sm:p-6">
                  <h3 className="font-display text-[20px] text-ink">Data sources</h3>
                  <div className="mt-4 flex items-center gap-3 rounded-md border border-line/70 bg-panel-2/30 p-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full border border-ice/25 bg-ice/10 text-ice">
                      <IconNasa className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12px] text-ink">TESS Mission</div>
                      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-dim">2018 — present</div>
                    </div>
                    <button onClick={() => navigate("catalog")} className="btn btn-ghost ml-auto !px-3 !py-1.5 text-[10px]">
                      View data <IconArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* FEATURED CANDIDATE                                               */}
      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:py-24">
        <Reveal>
          <SectionHeading
            eyebrow="Candidate of the week"
            title={
              <>
                Worlds under <em className="italic text-mint-soft">review</em>.
              </>
            }
            description="Each candidate is ranked by transit significance, stellar-activity rejection and independent radial-velocity support."
            action={
              <button onClick={() => navigate("catalog")} className="btn btn-quiet">
                Full catalog <IconArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
        </Reveal>

        <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Reveal>
            <div className="panel panel-hover overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
                <div className="relative min-h-[280px] overflow-hidden border-b border-line/70 md:border-b-0 md:border-r">
                  <img
                    src={PLANET_IMAGES[featured.image]}
                    alt={featured.designation}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-[2000ms] hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_35%,rgba(4,8,14,0.75)_100%)]" />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/95 to-transparent p-4">
                    <div className="font-mono text-[8.5px] uppercase tracking-[0.2em] text-mint">Featured candidate</div>
                    <div className="mt-1 font-display text-[26px] text-ink">{featured.designation}</div>
                  </div>
                  <div className="absolute left-4 top-4 flex gap-2">
                    <HZBadge status={featured.hz} />
                  </div>
                </div>
                <div className="p-5 sm:p-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge border-amber/30 bg-amber/10 text-amber">High confidence</span>
                    <span className="badge border-line bg-white/[0.03] text-dim">{featured.mission} · {featured.year}</span>
                  </div>
                  <h3 className="mt-4 font-display text-[34px] leading-none text-ink">{featured.designation}</h3>
                  <p className="mt-2 text-[12.5px] text-muted">A potentially habitable sub-Neptune</p>
                  <div className="mt-6 grid grid-cols-2 gap-4 border-y border-line/60 py-5 sm:grid-cols-4">
                    {[
                      { k: "Radius", v: featured.radiusLabel },
                      { k: "Period", v: `${featured.periodDays} d` },
                      { k: "Teq", v: `${featured.teqK} K` },
                      { k: "Distance", v: `${featured.distanceLy} ly` },
                    ].map((s) => (
                      <div key={s.k}>
                        <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">{s.k}</div>
                        <div className="mt-1.5 font-mono text-[12px] text-ink">{s.v}</div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-5 text-[12.5px] leading-relaxed text-muted">{featured.summary}</p>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button onClick={() => navigate("catalog", { q: featured.designation })} className="btn btn-primary !py-2 text-[12px]">
                      View candidate <IconArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">Confidence</span>
                      <ConfidenceMeter value={featured.confidence} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="panel flex h-full flex-col p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-[22px] text-ink">Recent detections</h3>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">Last 24 h</span>
              </div>
              <div className="mt-4 flex-1 divide-y divide-line/60">
                {recent.map((r, i) => (
                  <button
                    key={r.id}
                    onClick={() => navigate("catalog", { q: r.designation })}
                    className="group flex w-full items-center gap-3 py-3.5 text-left"
                  >
                    <PlanetThumb src={PLANET_IMAGES[r.image]} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] text-ink transition group-hover:text-mint">{r.designation}</span>
                      <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.1em] text-dim">
                        {r.type}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-mono text-[9px] text-dim">{["2h ago", "3h ago", "5h ago", "8h ago"][i]}</span>
                      <span className="mt-1 block font-mono text-[9px] text-mint/80">{Math.round(r.confidence * 100)}%</span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-4 border-t border-line/60 pt-4">
                <div className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                  <span>Phased transit · {featured.designation}</span>
                  <span className="text-amber">model fit</span>
                </div>
                <div className="mt-2">
                  <LightCurve data={phased.data} model={phased.model} height={118} showDots={false} xLabel="Phase" yLabel="Flux" seed={4} xFormat={(t) => (t * 2 - 1).toFixed(1)} />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* CATALOG PREVIEW                                                  */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-y border-line/60 bg-void/40">
        <div className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:py-24">
          <Reveal>
            <SectionHeading
              eyebrow="Exoplanet catalog"
              title={
                <>
                  A catalogue built on <em className="italic text-mint-soft">evidence</em>.
                </>
              }
              description="Confirmed planets, validated candidates and rejected false positives — each with its detection provenance and model confidence."
              action={
                <button onClick={() => navigate("catalog")} className="btn btn-ghost">
                  Search 6,412 candidates <IconArrowRight className="h-3.5 w-3.5" />
                </button>
              }
            />
          </Reveal>

          <Reveal delay={60}>
            <div className="panel mt-10 w-full overflow-hidden">
              <div className="w-full max-w-full overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line/70 bg-panel-2/30">
                      {["Designation", "Host star", "Radius", "Period", "Teq", "Habitable zone", "Confidence"].map((h) => (
                        <th key={h} className="px-5 py-3 font-mono text-[8.5px] font-normal uppercase tracking-[0.16em] text-dim">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {CATALOG.slice(0, 5).map((row) => (
                      <CatalogRow key={row.id} row={row} />
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-line/60 px-5 py-3">
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
                  Showing 5 of 6,412 · updated 04:12 UT
                </span>
                <button onClick={() => navigate("catalog")} className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-mint transition hover:text-mint-soft">
                  Open catalog <IconArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* CTA                                                              */}
      {/* ---------------------------------------------------------------- */}
      <section className="mx-auto max-w-[1440px] px-5 pt-20 sm:px-8 lg:pt-24">
        <Reveal>
          <div className="panel relative overflow-hidden">
            <img src={PLANET_IMAGES.ocean} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
            <div className="absolute inset-0 bg-gradient-to-r from-abyss via-abyss/90 to-abyss/40" />
            <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center">
              <div>
                <div className="eyebrow mb-4 flex items-center gap-3">
                  <span className="h-px w-7 bg-mint/50" /> Join the survey
                </div>
                <h2 className="font-display text-[36px] leading-[1.06] text-ink sm:text-[46px]">
                  Begin your next <em className="italic text-mint-soft">discovery</em>.
                </h2>
                <p className="mt-4 max-w-lg text-[13.5px] leading-relaxed text-muted">
                  Create a research workspace, ingest mission data and run validated signal
                  analysis on the systems that matter to your programme.
                </p>
              </div>
              <div className="flex flex-col gap-3 lg:items-end">
                <button onClick={() => navigate("auth", { mode: "signup" })} className="btn btn-primary w-full sm:w-auto">
                  Create research account <IconArrowRight className="h-4 w-4" />
                </button>
                <button onClick={() => navigate("explorer")} className="btn btn-ghost w-full sm:w-auto">
                  Explore the orrery
                </button>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">
                  No card required · Academic access
                </span>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}

function CatalogRow({ row }: { row: CatalogEntry }) {
  return (
    <tr
      onClick={() => navigate("catalog", { q: row.designation })}
      className="group cursor-pointer transition-colors hover:bg-white/[0.025]"
    >
      <td className="px-5 py-3.5">
        <div className="flex items-center gap-3">
          <PlanetThumb src={PLANET_IMAGES[row.image]} size={28} />
          <div>
            <div className="text-[12.5px] text-ink transition group-hover:text-mint">{row.designation}</div>
            <div className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-dim">{row.type}</div>
          </div>
        </div>
      </td>
      <td className="px-5 py-3.5 text-[12px] text-muted">{row.host}</td>
      <td className="px-5 py-3.5 font-mono text-[11px] text-muted">{row.radiusLabel}</td>
      <td className="px-5 py-3.5 font-mono text-[11px] text-muted">{row.periodDays} d</td>
      <td className="px-5 py-3.5 font-mono text-[11px] text-muted">{row.teqK} K</td>
      <td className="px-5 py-3.5">
        <HZBadge status={row.hz} />
      </td>
      <td className="px-5 py-3.5">
        <ConfidenceMeter value={row.confidence} />
      </td>
    </tr>
  );
}

export const HOME_ICONS = { IconTelescope, IconStar, IconChart, HZ_LABEL };
