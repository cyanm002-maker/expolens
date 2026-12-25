import { useEffect, useMemo, useRef, useState } from "react";
import { Donut, LightCurve, MiniOrrery, Sparkline } from "../components/Charts";
import { ConfidenceMeter, HZBadge, PlanetThumb } from "../components/ui";
import { TargetCommandBar, targetBadgeTone } from "../components/AnalysisControls";
import { LightCurveChart } from "../components/LightCurveChart";
import { PeriodogramChart } from "../components/PeriodogramChart";
import { FlareLightCurveChart } from "../components/FlareLightCurveChart";
import { TransitComparisonChart } from "../components/TransitComparisonChart";
import { PipelineTelemetry, type PipelineStatus } from "../components/PipelineTelemetry";
import type { PortalTab } from "../components/Layout";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconChart,
  IconChevronRight,
  IconDatabase,
  IconDownload,
  IconFlare,
  IconNasa,
  IconOrbit,
  IconPlus,
  IconSearch,
  IconStar,
  IconWave,
} from "../components/Icons";
import { CATALOG } from "../data/catalog";
import { PLANET_IMAGES } from "../data/images";
import {
  TARGETS,
  generateContinuousLightCurve,
  generateLightCurve,
  generateOddEvenTransits,
  generatePeriodogram,
  getTargetByIdOrQuery,
} from "../data/targets";
import { buildCopilotReply, exportTargetDossier, type SessionUser } from "../utils/dossier";
import { buildLightCurve, mulberry32 } from "../utils/random";
import { navigate } from "../router";
import { cn } from "../utils/cn";

export default function Portal({
  user,
  activeTab,
  onSelectTab,
  selectedTargetId,
  onSelectTarget,
}: {
  user: SessionUser | null;
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  selectedTargetId: string;
  onSelectTarget: (id: string) => void;
}) {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const activeTarget = useMemo(
    () => (TARGETS as any[]).find((t) => t.id === selectedTargetId) || TARGETS[0],
    [selectedTargetId],
  );
  const featured = CATALOG[1];

  // Live workspace analysis state
  const [query, setQuery] = useState(activeTarget.name);
  const [mission, setMission] = useState(activeTarget.mission);
  const [quarter, setQuarter] = useState(activeTarget.quarter);
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus>("idle");
  const [trialPeriod, setTrialPeriod] = useState<number>(activeTarget.period);
  const [periodDraft, setPeriodDraft] = useState(activeTarget.period.toFixed(5));
  const [flareMode, setFlareMode] = useState<"detrended" | "raw">("detrended");
  const [toast, setToast] = useState("");
  const timersRef = useRef<number[]>([]);

  // Copilot state
  const [chatMessages, setChatMessages] = useState<{ role: "assistant" | "user"; text: string }[]>([
    {
      role: "assistant",
      text: `Loaded ${activeTarget.name} (${activeTarget.catalogId}) in demonstration mode. Ask about transit geometry, flare events, Gaia DR3 RUWE, or vetting checks.`,
    },
  ]);
  const [chatInput, setChatInput] = useState("");

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    setQuery(activeTarget.name);
    setMission(activeTarget.mission);
    setQuarter(activeTarget.quarter);
    setTrialPeriod(activeTarget.period);
    setPeriodDraft(activeTarget.period.toFixed(5));
    setChatMessages([
      {
        role: "assistant",
        text: `Loaded ${activeTarget.name} (${activeTarget.catalogId}). Ask about orbital period, stellar flares, Gaia DR3 verification, or vetting results.`,
      },
    ]);
  }, [activeTarget]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout((window as any).__exolensPortalToast);
    (window as any).__exolensPortalToast = window.setTimeout(() => setToast(""), 2600);
  };

  const isAnalyzing = ["fetching", "detrending", "searching", "classifying"].includes(pipelineStatus);

  const handleRunAnalysis = () => {
    const match = getTargetByIdOrQuery(query);
    timersRef.current.forEach((id) => window.clearTimeout(id));
    setPipelineStatus("fetching");
    const schedule: { delay: number; fn: () => void }[] = [
      { delay: 800, fn: () => setPipelineStatus("detrending") },
      { delay: 1600, fn: () => setPipelineStatus("searching") },
      { delay: 2500, fn: () => setPipelineStatus("classifying") },
      {
        delay: 3250,
        fn: () => {
          onSelectTarget(match.id);
          setQuery(match.name);
          setTrialPeriod(match.period);
          setPeriodDraft(match.period.toFixed(5));
          setPipelineStatus("done");
          showToast(`Analysis complete for ${match.name}`);
        },
      },
      { delay: 4800, fn: () => setPipelineStatus("idle") },
    ];
    timersRef.current = schedule.map(({ delay, fn }) => window.setTimeout(fn, delay));
  };

  const handleExport = () => {
    const file = exportTargetDossier(activeTarget, mission, quarter, trialPeriod);
    showToast(`Exported ${file}`);
  };

  const handleSendChat = (promptText?: string) => {
    const text = (promptText ?? chatInput).trim();
    if (!text) return;
    setChatMessages((prev) => [
      ...prev,
      { role: "user", text },
      { role: "assistant", text: buildCopilotReply(activeTarget, text) },
    ]);
    setChatInput("");
  };

  const lightCurve = useMemo(
    () =>
      buildLightCurve({
        seed: range === "7d" ? 2 : range === "90d" ? 9 : 5,
        points: 230,
        transits: [
          { at: 0.44, width: 0.045, depth: 0.013 },
          { at: 0.79, width: 0.03, depth: 0.007 },
        ],
      }),
    [range],
  );

  const activity = useMemo(() => {
    const rnd = mulberry32(77);
    return Array.from({ length: 42 }, (_, i) => 0.3 + rnd() * 0.4 + (i % 9 === 0 ? 0.3 : 0));
  }, []);

  const targetLightCurve = useMemo(
    () => generateLightCurve(activeTarget, trialPeriod),
    [activeTarget, trialPeriod],
  );
  const periodogramData = useMemo(() => generatePeriodogram(activeTarget), [activeTarget]);
  const oddEvenData = useMemo(() => generateOddEvenTransits(activeTarget), [activeTarget]);
  const continuousCurve = useMemo(() => generateContinuousLightCurve(activeTarget), [activeTarget]);

  const hzPositionPct = useMemo(() => {
    const { semiMajorAu, hzInnerAu, hzOuterAu } = activeTarget.stellar;
    const min = hzInnerAu * 0.25;
    const max = hzOuterAu * 1.45;
    const clamped = Math.max(min, Math.min(max, semiMajorAu));
    return ((clamped - min) / (max - min)) * 100;
  }, [activeTarget]);

  const planetProb =
    activeTarget.status === "warn"
      ? Math.max(0, Number((100 - activeTarget.ebProb - activeTarget.otherProb).toFixed(1)))
      : activeTarget.confidence;

  const periodStep = activeTarget.period >= 20 ? 0.05 : activeTarget.period >= 5 ? 0.005 : 0.001;
  const isPeriodDetuned = Math.abs(trialPeriod - activeTarget.period) > activeTarget.period * 0.0005;

  const quickTools = [
    { label: "Search Exoplanets", icon: <IconSearch className="h-4 w-4" />, action: () => navigate("catalog") },
    { label: "Analyse Stellar Data", icon: <IconWave className="h-4 w-4" />, action: () => onSelectTab("analysis") },
    { label: "Detect Flares", icon: <IconFlare className="h-4 w-4" />, action: () => onSelectTab("flares") },
    { label: "View Planetary Systems", icon: <IconOrbit className="h-4 w-4" />, action: () => navigate("explorer") },
  ];

  const greetingName = user?.name || "Dr. Gellert";

  return (
    <div className="mx-auto max-w-[1240px]">
      {pipelineStatus !== "idle" && (
        <div className="-mx-4 -mt-6 mb-6 sm:-mx-6 lg:-mx-7">
          <PipelineTelemetry status={pipelineStatus} onRetry={handleRunAnalysis} />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
            <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-mint">
              Observation window open · demo dataset
            </span>
          </div>
          <h1 className="mt-3 font-display text-[34px] leading-none text-ink sm:text-[40px]">
            {activeTab === "dashboard"
              ? "Research Dashboard"
              : activeTab === "analysis"
                ? "Stellar & Transit Analysis"
                : activeTab === "flares"
                  ? "Stellar Flare Detection"
                  : activeTab === "vetting"
                    ? "Vetting & Stellar Context"
                    : "Research Copilot"}
          </h1>
          <p className="mt-2 text-[12.5px] text-muted">
            Welcome back, {greetingName} · Active target: {activeTarget.name} ({activeTarget.catalogId})
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExport} className="btn btn-quiet !py-2 text-[11.5px]">
            <IconDownload className="h-3.5 w-3.5" /> Export report
          </button>
          <button onClick={() => onSelectTab("analysis")} className="btn btn-primary !py-2 text-[11.5px]">
            <IconPlus className="h-3.5 w-3.5" /> New analysis
          </button>
        </div>
      </div>

      {/* Show command bar on analysis / flares / vetting tabs */}
      {activeTab !== "dashboard" && (
        <div className="mt-5">
          <TargetCommandBar
            query={query}
            onQueryChange={setQuery}
            mission={mission}
            onMissionChange={setMission}
            quarter={quarter}
            onQuarterChange={setQuarter}
            isAnalyzing={isAnalyzing}
            onRunAnalysis={handleRunAnalysis}
            onSelectTargetId={onSelectTarget}
            onExportDossier={handleExport}
          />
        </div>
      )}

      {/* ---------------- TAB 1: DASHBOARD (EXACT NEW DESIGN) ---------------- */}
      {activeTab === "dashboard" && (
        <>
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_316px]">
            <div className="flex min-w-0 flex-col gap-4">
              {/* featured candidate */}
              <div className="panel overflow-hidden">
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge border-amber/30 bg-amber/10 text-amber">High confidence</span>
                      <HZBadge status={featured.hz} />
                    </div>
                    <h2 className="mt-4 font-display text-[34px] leading-none text-ink sm:text-[40px]">
                      {featured.designation}
                    </h2>
                    <p className="mt-2 text-[12.5px] text-muted">A potentially habitable sub-Neptune</p>
                    <div className="mt-5 flex flex-wrap gap-x-7 gap-y-3">
                      {[
                        { k: "Radius", v: featured.radiusLabel },
                        { k: "Period", v: `${featured.periodDays} days` },
                        { k: "Teq", v: `${featured.teqK} K` },
                      ].map((s) => (
                        <div key={s.k} className="flex items-baseline gap-2">
                          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">{s.k}</span>
                          <span className="font-mono text-[11.5px] text-ink">{s.v}</span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button onClick={() => onSelectTab("analysis")} className="btn btn-ghost !py-2 text-[11.5px]">
                        View details <IconArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">Confidence</span>
                        <ConfidenceMeter value={featured.confidence} />
                      </span>
                    </div>
                  </div>
                  <div className="relative min-h-[220px] overflow-hidden border-t border-line/60 md:border-l md:border-t-0">
                    <img src={PLANET_IMAGES[featured.image]} alt={featured.designation} className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_25%,rgba(6,14,23,0.75)_100%)]" />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-void/95 to-transparent p-4">
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-mint">TOI · 124 ly</span>
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/50">JWST Cycle 3</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* charts row */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="panel p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-[20px] text-ink">Stellar Light Curve</h3>
                      <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                        {activeTarget.name} · {range} window
                      </div>
                    </div>
                    <div className="seg">
                      {(["7d", "30d", "90d"] as const).map((r) => (
                        <button key={r} data-active={range === r} onClick={() => setRange(r)}>
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3">
                    <LightCurve data={lightCurve} height={172} yMin={0.975} yMax={1.006} xLabel="Time (days)" yLabel="Flux" transitLabel="T₁" seed={3} />
                  </div>
                </div>

                <div className="panel p-5">
                  <h3 className="font-display text-[20px] text-ink">Exoplanet Distribution</h3>
                  <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                    By planetary radius class
                  </div>
                  <div className="mt-4 flex justify-center">
                    <Donut
                      size={150}
                      centerValue="6,412"
                      centerLabel="candidates"
                      segments={[
                        { label: "Small · < 1.5 R⊕", value: 2684, color: "#74e3cf" },
                        { label: "Medium · 1.5–4 R⊕", value: 2180, color: "#7fb6d9" },
                        { label: "Large · > 4 R⊕", value: 1548, color: "#e9a94d" },
                      ]}
                    />
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                    <span>Archive sync</span>
                    <span className="text-mint">04:12 UT</span>
                  </div>
                </div>
              </div>

              {/* lower row */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="panel p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-[20px] text-ink">Recent discoveries</h3>
                    <button onClick={() => navigate("catalog")} className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-mint transition hover:text-mint-soft">
                      View all
                    </button>
                  </div>
                  <div className="mt-3 divide-y divide-line/60">
                    {CATALOG.slice(0, 4).map((r, i) => (
                      <button
                        key={r.id}
                        onClick={() => navigate("catalog", { q: r.designation })}
                        className="group flex w-full items-center gap-3 py-2.5 text-left"
                      >
                        <PlanetThumb src={PLANET_IMAGES[r.image]} size={30} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] text-ink transition group-hover:text-mint">{r.designation}</span>
                          <span className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-dim">{r.type}</span>
                        </span>
                        <span className="font-mono text-[8.5px] text-dim">{["2h ago", "3h ago", "5h ago", "8h ago"][i]}</span>
                        <IconChevronRight className="h-3 w-3 text-line transition group-hover:text-mint" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="panel p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-display text-[20px] text-ink">Flare activity</h3>
                      <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                        {activeTarget.name} · last 6 h
                      </div>
                    </div>
                    <span className="badge border-amber/30 bg-amber/10 text-amber">Elevated</span>
                  </div>
                  <div className="mt-4">
                    <Sparkline values={activity} color="#e9a94d" height={56} />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line/60 pt-3">
                    {[
                      { k: "Events", v: String(activeTarget.flares.length) },
                      { k: "Peak ppm", v: `+${activeTarget.flares[0]?.amplitudePpm ?? 0}` },
                      { k: "SNR", v: String(activeTarget.snr) },
                    ].map((s) => (
                      <div key={s.k}>
                        <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-dim">{s.k}</div>
                        <div className="mt-1 font-mono text-[11.5px] text-ink">{s.v}</div>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => onSelectTab("flares")} className="mt-4 flex w-full items-center justify-between rounded-md border border-line/70 bg-panel-2/30 px-3 py-2 font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted transition hover:border-mint/30 hover:text-mint">
                    Open flare analysis <IconArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* side column */}
            <div className="flex flex-col gap-4">
              <div className="panel p-5">
                <h3 className="font-display text-[20px] text-ink">Quick tools</h3>
                <div className="mt-3 divide-y divide-line/60">
                  {quickTools.map((t) => (
                    <button
                      key={t.label}
                      onClick={t.action}
                      className="group flex w-full items-center gap-3 py-3 text-left"
                    >
                      <span className="grid h-8 w-8 place-items-center rounded-full border border-line bg-panel-2/50 text-mint/80 transition group-hover:border-mint/30 group-hover:text-mint">
                        {t.icon}
                      </span>
                      <span className="text-[11.5px] text-muted transition group-hover:text-ink">{t.label}</span>
                      <IconChevronRight className="ml-auto h-3.5 w-3.5 text-line transition group-hover:translate-x-0.5 group-hover:text-mint" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="panel p-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-[20px] text-ink">System status</h3>
                  <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
                </div>
                <div className="mt-3 divide-y divide-line/60">
                  {[
                    { l: "TESS archive", v: "Demo mode", ok: false },
                    { l: "ExoNet v4.2", v: "Simulated", ok: true },
                    { l: "Gaia DR3", v: `RUWE ${activeTarget.gaiaDr3.ruwe}`, ok: activeTarget.gaiaDr3.status === "verified" },
                    { l: "Vetting checks", v: `${activeTarget.vetting.filter((v: any) => v.status === "pass").length}/${activeTarget.vetting.length} pass`, ok: true },
                  ].map((s) => (
                    <div key={s.l} className="flex items-center justify-between py-2.5">
                      <span className="flex items-center gap-2 text-[11px] text-muted">
                        <span className={cn("h-1.5 w-1.5 rounded-full", s.ok ? "bg-mint" : "bg-amber")} />
                        {s.l}
                      </span>
                      <span className={cn("font-mono text-[9.5px]", s.ok ? "text-mint/80" : "text-amber/80")}>{s.v}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel flex-1 p-5">
                <h3 className="font-display text-[20px] text-ink">System overview</h3>
                <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                  TOI-700 · top-down
                </div>
                <div className="mt-2 flex justify-center">
                  <MiniOrrery className="h-[198px] w-[198px]" />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    { c: "#e9a94d", l: "Star" },
                    { c: "#d9a06a", l: "Planet b" },
                    { c: "#8fc7d8", l: "Planet c" },
                    { c: "#74e3cf", l: "Planet d" },
                  ].map((l) => (
                    <div key={l.l} className="flex items-center gap-1.5 text-[10px] text-muted">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: l.c }} />
                      {l.l}
                    </div>
                  ))}
                </div>
                <button onClick={() => navigate("explorer")} className="btn btn-quiet mt-4 w-full !py-2 text-[10.5px]">
                  Open orrery <IconArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          <div className="panel mt-4 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full border border-ice/25 bg-ice/10 text-ice">
                <IconNasa className="h-5 w-5" />
              </span>
              <div>
                <div className="text-[12px] text-ink">Mission data sources</div>
                <div className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                  Kepler · TESS · Gaia DR3 · NASA Exoplanet Archive
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { icon: <IconDatabase className="h-3.5 w-3.5" />, l: "Archive", fn: () => navigate("catalog") },
                { icon: <IconChart className="h-3.5 w-3.5" />, l: "Telemetry", fn: () => onSelectTab("analysis") },
                { icon: <IconStar className="h-3.5 w-3.5" />, l: "Catalog", fn: () => navigate("catalog") },
              ].map((b) => (
                <button key={b.l} onClick={b.fn} className="btn btn-quiet !px-3 !py-1.5 text-[10px]">
                  {b.icon} {b.l}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ---------------- TAB 2: STELLAR & TRANSIT ANALYSIS ---------------- */}
      {activeTab === "analysis" && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_330px]">
            <div className="panel min-w-0 p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="eyebrow">01 / Phase-Folded Light Curve</span>
                  <h2 className="mt-1 font-display text-[24px] text-ink">{activeTarget.name}</h2>
                </div>
                <span className={cn("badge", targetBadgeTone(activeTarget.status))}>
                  {activeTarget.statusLabel} · SNR {activeTarget.snr}
                </span>
              </div>
              <LightCurveChart
                cadences={targetLightCurve.cadences}
                bins={targetLightCurve.bins}
                depthPpm={activeTarget.depthPpm}
                height={285}
              />
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line/70 bg-void/45 px-4 py-3">
                <div>
                  <div className="mono-label">Trial Orbital Period</div>
                  <p className="mt-1 text-[11px] text-muted">
                    {isPeriodDetuned
                      ? `Detuned from ${activeTarget.period} d — phase coherence reduced.`
                      : "Nudge period to test transit coherence."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {isPeriodDetuned && (
                    <button
                      onClick={() => {
                        setTrialPeriod(activeTarget.period);
                        setPeriodDraft(activeTarget.period.toFixed(5));
                      }}
                      className="btn btn-quiet !px-2.5 !py-1.5 font-mono text-[10px]"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const next = Math.max(0.1, Number((trialPeriod - periodStep).toFixed(5)));
                      setTrialPeriod(next);
                      setPeriodDraft(next.toFixed(5));
                    }}
                    className="grid h-8 w-8 place-items-center rounded-md border border-line bg-panel text-muted hover:border-mint/40 hover:text-mint"
                  >
                    −
                  </button>
                  <label className="flex items-center gap-1 rounded-md border border-line bg-void px-2.5 py-1.5 font-mono text-[12px] text-ink">
                    <input
                      value={periodDraft}
                      onChange={(e) => setPeriodDraft(e.target.value)}
                      onBlur={() => {
                        const parsed = Number.parseFloat(periodDraft);
                        if (Number.isFinite(parsed) && parsed > 0.05) {
                          setTrialPeriod(parsed);
                          setPeriodDraft(parsed.toFixed(5));
                        } else {
                          setPeriodDraft(trialPeriod.toFixed(5));
                        }
                      }}
                      className="w-20 bg-transparent text-right focus:outline-none"
                    />
                    <span className="text-dim">d</span>
                  </label>
                  <button
                    onClick={() => {
                      const next = Math.max(0.1, Number((trialPeriod + periodStep).toFixed(5)));
                      setTrialPeriod(next);
                      setPeriodDraft(next.toFixed(5));
                    }}
                    className="grid h-8 w-8 place-items-center rounded-md border border-line bg-panel text-muted hover:border-mint/40 hover:text-mint"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="panel p-5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow">02 / Classification</span>
                  <span className="badge border-amber/30 bg-amber/10 text-amber">Demo</span>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <span className="font-display text-[24px] text-ink">{activeTarget.classification}</span>
                  <span className={cn("font-mono text-[20px] tabular", activeTarget.status === "warn" ? "text-amber" : "text-mint")}>
                    {activeTarget.confidence}%
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {[
                    { label: "Planet candidate", val: planetProb, bar: "bg-mint" },
                    { label: "Eclipsing binary", val: activeTarget.ebProb, bar: "bg-ice" },
                    { label: "Other false positive", val: activeTarget.otherProb, bar: "bg-amber" },
                  ].map((p) => (
                    <div key={p.label}>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-muted">{p.label}</span>
                        <span className="font-mono text-ink">{p.val}%</span>
                      </div>
                      <div className="h-[4px] overflow-hidden rounded-full bg-white/[0.06]">
                        <div className={cn("h-full rounded-full", p.bar)} style={{ width: `${p.val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel p-5">
                <span className="eyebrow">03 / Parameters</span>
                <dl className="mt-3 divide-y divide-line/60 text-[12px]">
                  {[
                    ["Period", `${activeTarget.period} ± ${activeTarget.periodErr} d`],
                    ["Depth", `${activeTarget.depthPpm} ± ${activeTarget.depthErr} ppm`],
                    ["Duration", `${activeTarget.durationHours} ± ${activeTarget.durationErr} h`],
                    ["Radius", `${activeTarget.radiusEarth} ± ${activeTarget.radiusErr} R⊕`],
                    ["Eq. temp", `${activeTarget.eqTempK.toLocaleString()} ± ${activeTarget.eqTempErr} K`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between py-2">
                      <dt className="text-muted">{k}</dt>
                      <dd className="font-mono text-[11px] text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-[22px] text-ink">BLS Power Spectrum</h3>
                <span className="font-mono text-[9.5px] text-mint">Peak {activeTarget.period} d</span>
              </div>
              <PeriodogramChart data={periodogramData} bestPeriod={activeTarget.period} />
            </div>

            <div className="panel p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-[22px] text-ink">Odd vs. Even Transits</h3>
                <span className={cn("badge", activeTarget.transitGeometry.oddEvenSigma > 2 ? "border-ember/40 bg-ember/10 text-ember" : "border-mint/30 bg-mint/10 text-mint")}>
                  Δ = {activeTarget.transitGeometry.oddEvenSigma}σ
                </span>
              </div>
              <TransitComparisonChart
                points={oddEvenData}
                oddDepth={activeTarget.transitGeometry.oddDepthPpm}
                evenDepth={activeTarget.transitGeometry.evenDepthPpm}
              />
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB 3: FLARE DETECTION ---------------- */}
      {activeTab === "flares" && (
        <div className="mt-5 space-y-4">
          <div className="panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="eyebrow">Continuous Photometry</span>
                <h2 className="mt-1 font-display text-[26px] text-ink">
                  {activeTarget.name} · Flare Timeline
                </h2>
              </div>
              <div className="seg">
                <button data-active={flareMode === "detrended"} onClick={() => setFlareMode("detrended")}>
                  Detrended Flux
                </button>
                <button data-active={flareMode === "raw"} onClick={() => setFlareMode("raw")}>
                  Raw Trend
                </button>
              </div>
            </div>
            <FlareLightCurveChart points={continuousCurve} flares={activeTarget.flares} mode={flareMode} />
          </div>

          <div className="panel w-full overflow-hidden">
            <div className="flex items-center justify-between border-b border-line/60 px-4 py-4 sm:px-5">
              <h3 className="font-display text-[22px] text-ink">Detected Flare Catalog</h3>
              <span className="badge border-amber/30 bg-amber/10 text-amber">{activeTarget.flares.length} events</span>
            </div>
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line/60">
                    {["Event ID", "Peak BTJD", "Duration (min)", "Amplitude (ppm)", "Est. Energy (erg)", "Class"].map((h) => (
                      <th key={h} className="px-5 py-3 font-mono text-[8.5px] font-normal uppercase tracking-[0.14em] text-dim">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {activeTarget.flares.map((f: any) => (
                    <tr key={f.id} className="hover:bg-white/[0.025]">
                      <td className="px-5 py-3 font-mono text-[11px] text-amber">{f.id}</td>
                      <td className="px-5 py-3 font-mono text-[11px] text-muted">{f.peakBtjd}</td>
                      <td className="px-5 py-3 font-mono text-[11px] text-muted">{f.durationMin}</td>
                      <td className="px-5 py-3 font-mono text-[11px] text-ink">+{f.amplitudePpm}</td>
                      <td className="px-5 py-3 font-mono text-[11px] text-muted">{f.energyErg}</td>
                      <td className="px-5 py-3 text-[12px] text-muted">{f.classification}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB 4: VETTING & STELLAR CONTEXT ---------------- */}
      {activeTab === "vetting" && (
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="panel p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <span className="eyebrow">False-Positive Screening</span>
                <h2 className="mt-1 font-display text-[24px] text-ink">Automated Vetting Checks</h2>
              </div>
              <span className={cn("badge", targetBadgeTone(activeTarget.status))}>
                {activeTarget.vetting.filter((v: any) => v.status === "pass").length}/{activeTarget.vetting.length} passed
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {activeTarget.vetting.map((check: any) => (
                <div key={check.name} className="panel-inset p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-ink">{check.name}</span>
                    <span className={cn("badge shrink-0", targetBadgeTone(check.status))}>{check.label}</span>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{check.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="panel p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-[22px] text-ink">Habitable Zone</h3>
                <span className="badge border-ice/35 bg-ice/10 text-ice">{activeTarget.stellar.spectralType}</span>
              </div>
              <div className="relative my-4 h-3 overflow-hidden rounded-full bg-gradient-to-r from-ember/50 via-mint/35 to-ice/40">
                <span
                  className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-void bg-ink shadow-[0_0_12px_rgba(116,227,207,0.9)]"
                  style={{ left: `${hzPositionPct}%` }}
                  title={`${activeTarget.name}: ${activeTarget.stellar.semiMajorAu} AU`}
                />
              </div>
              <div className="flex justify-between font-mono text-[9px] uppercase tracking-[0.12em] text-dim">
                <span>Inner hot</span>
                <span className="text-mint">HZ {activeTarget.stellar.hzInnerAu}–{activeTarget.stellar.hzOuterAu} AU</span>
                <span>Outer cold</span>
              </div>
              <dl className="mt-4 divide-y divide-line/60 text-[12px]">
                {[
                  ["Effective temp", `${activeTarget.stellar.teffK.toLocaleString()} K`],
                  ["Stellar radius", `${activeTarget.stellar.radiusSolar} R☉`],
                  ["Stellar mass", `${activeTarget.stellar.massSolar} M☉`],
                  ["Surface gravity", `log g = ${activeTarget.stellar.logG}`],
                  ["Metallicity", `[Fe/H] = ${activeTarget.stellar.metallicity}`],
                  ["Distance", `${activeTarget.stellar.distanceLy} ly`],
                  ["Gaia DR3 RUWE", `${activeTarget.gaiaDr3.ruwe}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-2">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-mono text-[11px] text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- TAB 5: RESEARCH COPILOT ---------------- */}
      {activeTab === "copilot" && (
        <div className="panel mt-5 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <span className="eyebrow">Interactive Analysis Assistant</span>
              <h2 className="mt-1 font-display text-[24px] text-ink">{activeTarget.name} Briefing</h2>
            </div>
            <span className="badge border-amber/30 bg-amber/10 text-amber">Local Demo Responses</span>
          </div>

          <div className="max-h-[360px] space-y-3 overflow-y-auto rounded-lg border border-line/70 bg-void/45 p-4">
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={cn(
                  "max-w-[85%] rounded-lg border px-4 py-2.5 text-[12.5px] leading-relaxed",
                  msg.role === "user"
                    ? "ml-auto border-mint/30 bg-mint/[0.1] text-ink"
                    : "border-line bg-panel/75 text-muted",
                )}
              >
                {msg.text}
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {[
              "Summarize vetting checks",
              "Check Gaia DR3 RUWE & crowding",
              "Any stellar flares detected?",
              "Is it in the habitable zone?",
            ].map((prompt) => (
              <button key={prompt} onClick={() => handleSendChat(prompt)} className="chip">
                {prompt}
              </button>
            ))}
          </div>

          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Ask about ${activeTarget.name}, flares, or derived parameters…`}
              className="field flex-1"
            />
            <button type="submit" className="btn btn-primary !px-5">
              Send
            </button>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg border border-mint/35 bg-void/95 px-4 py-2.5 font-mono text-[11px] text-mint shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
