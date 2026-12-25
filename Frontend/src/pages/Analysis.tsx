import { useEffect, useMemo, useRef, useState } from "react";
import { FlareChart, LightCurve, ModelBars } from "../components/Charts";
import { Reveal } from "../components/ui";
import { TargetCommandBar, targetBadgeTone } from "../components/AnalysisControls";
import { LightCurveChart } from "../components/LightCurveChart";
import { PeriodogramChart } from "../components/PeriodogramChart";
import { FlareLightCurveChart } from "../components/FlareLightCurveChart";
import { TransitComparisonChart } from "../components/TransitComparisonChart";
import { PipelineTelemetry, type PipelineStatus } from "../components/PipelineTelemetry";
import {
  IconArrowRight,
  IconCheck,
  IconCpu,
  IconDownload,
  IconFlare,
  IconInfo,
  IconShield,
  IconStar,
  IconWave,
} from "../components/Icons";
import {
  TARGETS,
  generateContinuousLightCurve,
  generateLightCurve,
  generateOddEvenTransits,
  generatePeriodogram,
  getTargetByIdOrQuery,
} from "../data/targets";
import { exportTargetDossier } from "../utils/dossier";
import { buildFlareSeries, buildLightCurve, buildPhasedTransit } from "../utils/random";
import { navigate } from "../router";
import { cn } from "../utils/cn";

interface FlareEvent {
  id: number;
  day: number;
  peak: number;
  duration: number;
  cls: "X" | "M" | "C";
  confidence: number;
}

export default function Analysis({
  selectedTargetId = "kepler-10",
  onSelectTarget,
}: {
  selectedTargetId?: string;
  onSelectTarget?: (id: string) => void;
}) {
  const activeTarget = useMemo(
    () => (TARGETS as any[]).find((t) => t.id === selectedTargetId) || TARGETS[0],
    [selectedTargetId],
  );

  // New design ExoNet state
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [threshold, setThreshold] = useState(0.3);

  // Existing ExoLens live analysis state
  const [query, setQuery] = useState(activeTarget.name);
  const [mission, setMission] = useState(activeTarget.mission);
  const [quarter, setQuarter] = useState(activeTarget.quarter);
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus>("idle");
  const [trialPeriod, setTrialPeriod] = useState<number>(activeTarget.period);
  const [periodDraft, setPeriodDraft] = useState(activeTarget.period.toFixed(5));
  const [flareMode, setFlareMode] = useState<"detrended" | "raw">("detrended");
  const [workbenchTab, setWorkbenchTab] = useState<"transit" | "bls" | "oddeven" | "flares" | "vetting">("transit");
  const [toast, setToast] = useState("");
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  useEffect(() => {
    setQuery(activeTarget.name);
    setMission(activeTarget.mission);
    setQuarter(activeTarget.quarter);
    setTrialPeriod(activeTarget.period);
    setPeriodDraft(activeTarget.period.toFixed(5));
  }, [activeTarget]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout((window as any).__exolensToast);
    (window as any).__exolensToast = window.setTimeout(() => setToast(""), 2600);
  };

  const isAnalyzing = ["fetching", "detrending", "searching", "classifying"].includes(pipelineStatus);

  const handleRunAnalysis = () => {
    const match = getTargetByIdOrQuery(query);
    clearTimers();
    setPipelineStatus("fetching");
    const schedule: { delay: number; fn: () => void }[] = [
      { delay: 800, fn: () => setPipelineStatus("detrending") },
      { delay: 1600, fn: () => setPipelineStatus("searching") },
      { delay: 2500, fn: () => setPipelineStatus("classifying") },
      {
        delay: 3250,
        fn: () => {
          onSelectTarget?.(match.id);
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

  const periodStep = activeTarget.period >= 20 ? 0.05 : activeTarget.period >= 5 ? 0.005 : 0.001;
  const isPeriodDetuned = Math.abs(trialPeriod - activeTarget.period) > activeTarget.period * 0.0005;

  const handleStepPeriod = (delta: number) => {
    const next = Math.max(0.1, Number((trialPeriod + delta).toFixed(5)));
    setTrialPeriod(next);
    setPeriodDraft(next.toFixed(5));
  };

  const handleCommitPeriod = () => {
    const parsed = Number.parseFloat(periodDraft);
    if (Number.isFinite(parsed) && parsed > 0.05) {
      setTrialPeriod(parsed);
      setPeriodDraft(parsed.toFixed(5));
    } else {
      setPeriodDraft(trialPeriod.toFixed(5));
    }
  };

  const handleExport = () => {
    const file = exportTargetDossier(activeTarget, mission, quarter, trialPeriod);
    showToast(`Exported ${file}`);
  };

  // Existing deterministic scientific generators
  const lightCurveData = useMemo(
    () => generateLightCurve(activeTarget, trialPeriod),
    [activeTarget, trialPeriod],
  );
  const periodogramData = useMemo(() => generatePeriodogram(activeTarget), [activeTarget]);
  const oddEvenData = useMemo(() => generateOddEvenTransits(activeTarget), [activeTarget]);
  const continuousData = useMemo(() => generateContinuousLightCurve(activeTarget), [activeTarget]);

  const planetProb =
    activeTarget.status === "warn"
      ? Math.max(0, Number((100 - activeTarget.ebProb - activeTarget.otherProb).toFixed(1)))
      : activeTarget.confidence;

  // Design's ExoNet flare series
  const flare = useMemo(
    () => buildFlareSeries(range === "7d" ? 8 : range === "90d" ? 21 : 3, range === "90d" ? 320 : 260),
    [range],
  );

  const events = useMemo<FlareEvent[]>(() => {
    const out: FlareEvent[] = [];
    const s = flare.series;
    let i = 0;
    let id = 1;
    while (i < s.length) {
      if (s[i].y > threshold) {
        let j = i;
        let peak = s[i];
        while (j < s.length && s[j].y > threshold) {
          if (s[j].y > peak.y) peak = s[j];
          j++;
        }
        const cls: FlareEvent["cls"] = peak.y > 0.6 ? "X" : peak.y > 0.42 ? "M" : "C";
        out.push({
          id: id++,
          day: peak.x * 30,
          peak: peak.y,
          duration: (j - i) * 2.6,
          cls,
          confidence: Math.min(0.995, 0.86 + peak.y * 0.16),
        });
        i = j;
      } else {
        i++;
      }
    }
    return out.sort((a, b) => b.peak - a.peak);
  }, [flare, threshold]);

  const rawCurve = useMemo(
    () =>
      buildLightCurve({
        seed: 17,
        points: 240,
        transits: [{ at: 0.46, width: 0.05, depth: 0.014 }],
        noise: 0.0038,
      }),
    [],
  );
  const phased = useMemo(() => buildPhasedTransit(23, 0.018), []);
  const meanAmp = events.length ? events.reduce((a, e) => a + e.peak, 0) / events.length : 0;

  return (
    <div className="pt-[70px]">
      <PipelineTelemetry status={pipelineStatus} onRetry={handleRunAnalysis} />

      <div className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-8 sm:px-8 sm:pt-10 lg:pt-14">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="eyebrow mb-4 flex items-center gap-3">
              <span className="h-px w-7 bg-mint/50" /> Signal analysis · ExoNet v4.2
            </div>
            <h1 className="font-display text-[34px] leading-none text-ink sm:text-[52px]">
              Stellar &amp; Flare Analysis
            </h1>
            <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-muted">
              Detrend, classify and validate planetary transits and stellar variability. Select any
              TIC/KIC/EPIC target below to run the demonstration BLS and classification pipeline.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="seg">
              {(["7d", "30d", "90d"] as const).map((r) => (
                <button key={r} data-active={range === r} onClick={() => setRange(r)}>
                  {r}
                </button>
              ))}
            </div>
            <button onClick={handleExport} className="btn btn-quiet !py-2 text-[11.5px]">
              <IconDownload className="h-3.5 w-3.5" /> Export dossier
            </button>
          </div>
        </div>

        {/* Live Target Command Bar (Preserves TIC/KIC search + Mission + Sector/Quarter + Run analysis) */}
        <div className="mt-8">
          <TargetCommandBar
            query={query}
            onQueryChange={setQuery}
            mission={mission}
            onMissionChange={setMission}
            quarter={quarter}
            onQuarterChange={setQuarter}
            isAnalyzing={isAnalyzing}
            onRunAnalysis={handleRunAnalysis}
            onSelectTargetId={(id) => onSelectTarget?.(id)}
            onExportDossier={handleExport}
          />
        </div>

        {/* stats */}
        <div className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-[14px] border border-line bg-line/60 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { k: "Active target", v: activeTarget.name, s: `${activeTarget.catalogId} · ${mission}` },
            { k: "Flares detected", v: String(activeTarget.flares.length), s: `${events.length} ExoNet window events` },
            { k: "BLS SNR", v: String(activeTarget.snr), s: `P = ${activeTarget.period} d` },
            { k: "Model confidence", v: `${activeTarget.confidence}%`, s: activeTarget.classification },
          ].map((s) => (
            <div key={s.k} className="min-w-0 bg-panel/80 p-4 sm:p-5">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">{s.k}</div>
              <div className="mt-2 break-words font-display text-[24px] leading-none text-ink tabular sm:text-[28px]">{s.v}</div>
              <div className="mt-1.5 break-words font-mono text-[8.5px] uppercase tracking-[0.12em] text-dim">{s.s}</div>
            </div>
          ))}
        </div>

        {/* Interactive Target Pipeline Workbench */}
        <Reveal>
          <div className="panel mt-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line/60 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eyebrow">Target Workbench · {activeTarget.catalogId}</span>
                  <span className={cn("badge", targetBadgeTone(activeTarget.status))}>
                    {activeTarget.statusLabel}
                  </span>
                  <span className="badge border-amber/30 bg-amber/10 text-amber">Demo Data</span>
                </div>
                <h2 className="mt-2 font-display text-[28px] leading-tight text-ink">
                  {activeTarget.name} <span className="text-[18px] text-dim">· {mission} {quarter}</span>
                </h2>
                <p className="mt-1 font-mono text-[10px] tracking-[0.08em] text-dim">{activeTarget.coords}</p>
              </div>
              <div className="seg flex-wrap">
                {[
                  { id: "transit", label: "Phase-Fold" },
                  { id: "bls", label: "BLS Spectrum" },
                  { id: "oddeven", label: "Odd / Even" },
                  { id: "flares", label: "Flare Curve" },
                  { id: "vetting", label: "Vetting" },
                ].map((t) => (
                  <button
                    key={t.id}
                    data-active={workbenchTab === t.id}
                    onClick={() => setWorkbenchTab(t.id as typeof workbenchTab)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,1fr)]">
              <div className="min-w-0">
                {workbenchTab === "transit" && (
                  <div>
                    <LightCurveChart
                      cadences={lightCurveData.cadences}
                      bins={lightCurveData.bins}
                      depthPpm={activeTarget.depthPpm}
                      height={290}
                    />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line/80 bg-void/45 px-4 py-3">
                      <div>
                        <div className="mono-label">Trial Orbital Period</div>
                        <p className="mt-1 text-[11.5px] text-muted">
                          {isPeriodDetuned
                            ? `Detuned from best fit (${activeTarget.period} d) — phase coherence smeared.`
                            : "Adjust period to test transit folding coherence. Scroll plot to zoom."}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isPeriodDetuned && (
                          <button
                            type="button"
                            onClick={() => {
                              setTrialPeriod(activeTarget.period);
                              setPeriodDraft(activeTarget.period.toFixed(5));
                            }}
                            className="btn btn-quiet !px-2.5 !py-1.5 font-mono text-[10px] uppercase"
                          >
                            Reset
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStepPeriod(-periodStep)}
                          className="grid h-8 w-8 place-items-center rounded-md border border-line bg-panel text-muted transition hover:border-mint/40 hover:text-mint"
                          aria-label="Decrease trial period"
                        >
                          −
                        </button>
                        <label className="flex items-center gap-1 rounded-md border border-line bg-void px-2.5 py-1.5 font-mono text-[12px] text-ink">
                          <input
                            type="text"
                            value={periodDraft}
                            onChange={(e) => setPeriodDraft(e.target.value)}
                            onBlur={handleCommitPeriod}
                            onKeyDown={(e) => e.key === "Enter" && handleCommitPeriod()}
                            className="w-20 bg-transparent text-right focus:outline-none"
                          />
                          <span className="text-dim">d</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleStepPeriod(periodStep)}
                          className="grid h-8 w-8 place-items-center rounded-md border border-line bg-panel text-muted transition hover:border-mint/40 hover:text-mint"
                          aria-label="Increase trial period"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {workbenchTab === "bls" && (
                  <div>
                    <PeriodogramChart data={periodogramData} bestPeriod={activeTarget.period} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-dim">
                      <span>Primary peak at {activeTarget.period} d · SNR {activeTarget.snr}</span>
                      <span>Half-period harmonic checked at 0.5× P</span>
                    </div>
                  </div>
                )}

                {workbenchTab === "oddeven" && (
                  <div>
                    <TransitComparisonChart
                      points={oddEvenData}
                      oddDepth={activeTarget.transitGeometry.oddDepthPpm}
                      evenDepth={activeTarget.transitGeometry.evenDepthPpm}
                    />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em]">
                      <span className="text-mint">Solid: Odd ({activeTarget.transitGeometry.oddDepthPpm} ppm)</span>
                      <span className="text-ice">Dashed: Even ({activeTarget.transitGeometry.evenDepthPpm} ppm)</span>
                      <span className={activeTarget.transitGeometry.oddEvenSigma > 2 ? "text-ember" : "text-mint"}>
                        Δ = {activeTarget.transitGeometry.oddEvenSigma}σ · {activeTarget.transitGeometry.morphology}
                      </span>
                    </div>
                  </div>
                )}

                {workbenchTab === "flares" && (
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                        Continuous 20-day photometry · {activeTarget.flares.length} event(s)
                      </span>
                      <div className="seg">
                        <button data-active={flareMode === "detrended"} onClick={() => setFlareMode("detrended")}>
                          Detrended
                        </button>
                        <button data-active={flareMode === "raw"} onClick={() => setFlareMode("raw")}>
                          Raw Trend
                        </button>
                      </div>
                    </div>
                    <FlareLightCurveChart
                      points={continuousData}
                      flares={activeTarget.flares}
                      mode={flareMode}
                    />
                  </div>
                )}

                {workbenchTab === "vetting" && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {activeTarget.vetting.map((check: any) => (
                      <div key={check.name} className="panel-inset p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[12.5px] font-medium text-ink">{check.name}</span>
                          <span className={cn("badge shrink-0", targetBadgeTone(check.status))}>
                            {check.label}
                          </span>
                        </div>
                        <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{check.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right column: ML Classification + Derived Parameters + Gaia DR3 */}
              <div className="flex flex-col gap-4">
                <div className="panel-inset p-4">
                  <div className="flex items-center justify-between">
                    <span className="mono-label">ML Classification</span>
                    <span className="badge border-amber/30 bg-amber/10 text-amber">Demo Model</span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <span className="font-display text-[24px] leading-none text-ink">
                      {activeTarget.classification}
                    </span>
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
                          <div className={cn("h-full rounded-full transition-all duration-500", p.bar)} style={{ width: `${p.val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="panel-inset p-4">
                  <span className="mono-label">Derived Parameters</span>
                  <dl className="mt-2.5 divide-y divide-line/60 text-[12px]">
                    {[
                      ["Orbital period", `${activeTarget.period} ± ${activeTarget.periodErr} d`],
                      ["Transit depth", `${activeTarget.depthPpm} ± ${activeTarget.depthErr} ppm`],
                      ["Duration", `${activeTarget.durationHours} ± ${activeTarget.durationErr} h`],
                      ["Planet radius", `${activeTarget.radiusEarth} ± ${activeTarget.radiusErr} R⊕`],
                      ["Equilibrium temp", `${activeTarget.eqTempK.toLocaleString()} ± ${activeTarget.eqTempErr} K`],
                      ["Impact param (b)", `${activeTarget.transitGeometry.impactParameter}`],
                    ].map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between py-2">
                        <dt className="text-muted">{k}</dt>
                        <dd className="font-mono text-[11px] text-ink">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-3 rounded-md border border-line/70 bg-void/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink">
                        Gaia DR3 · {activeTarget.gaiaDr3.sourceId.slice(0, 10)}…
                      </span>
                      <span className={cn("badge", targetBadgeTone(activeTarget.gaiaDr3.status))}>
                        RUWE {activeTarget.gaiaDr3.ruwe}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-dim">{activeTarget.gaiaDr3.note}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>

        {/* Design's Stellar Flare Detection section */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Reveal>
            <div className="panel p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-[22px] text-ink sm:text-[24px]">Stellar Flare Detection</h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-mint">
                      Analysis complete
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
                      · {activeTarget.name} · {range} · Mean ΔF {meanAmp.toFixed(3)}
                    </span>
                  </div>
                </div>
                <div className="flex w-full items-center gap-2 rounded-md border border-line bg-panel/40 px-3 py-1.5 sm:w-auto">
                  <IconFlare className="h-3.5 w-3.5 shrink-0 text-amber" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-dim">Threshold</span>
                  <input
                    type="range"
                    min={0.15}
                    max={0.6}
                    step={0.01}
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                    className="h-1 min-w-0 flex-1 cursor-pointer accent-mint sm:w-24 sm:flex-none"
                    aria-label="Flare detection threshold"
                  />
                  <span className="w-8 shrink-0 font-mono text-[9px] tabular text-mint">{threshold.toFixed(2)}</span>
                </div>
              </div>
              <div className="mt-4">
                <FlareChart series={flare.series} threshold={threshold} height={272} rangeLabel={range} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-3 bg-amber/70" /> Relative flux ΔF/F
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-px w-4 border-t border-dashed border-mint/60" /> Detection threshold
                </span>
                <span>{events.length} events above threshold</span>
              </div>
            </div>
          </Reveal>

          <div className="flex min-w-0 flex-col gap-4">
            <Reveal delay={60}>
              <div className="panel p-4 sm:p-6">
                <div className="flex items-center gap-2">
                  <IconCpu className="h-4 w-4 text-mint" />
                  <h3 className="font-display text-[20px] text-ink">Model performance</h3>
                </div>
                <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                  ExoNet v4.2 · validation split
                </div>
                <ModelBars
                  className="mt-4"
                  rows={[
                    { label: "Precision", value: 0.982 },
                    { label: "Recall", value: 0.964 },
                    { label: "F1 score", value: 0.973 },
                    { label: "Specificity", value: 0.991, tone: "linear-gradient(90deg,#8a6a2f,#e9a94d)" },
                  ]}
                />
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/60 pt-3">
                  {[
                    { k: "AUC", v: "0.994" },
                    { k: "FPR", v: "0.9%" },
                    { k: "Cadences", v: "1.4M" },
                  ].map((s) => (
                    <div key={s.k}>
                      <div className="font-mono text-[7.5px] uppercase tracking-[0.12em] text-dim">{s.k}</div>
                      <div className="mt-1 font-mono text-[11px] text-ink">{s.v}</div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            <Reveal delay={120}>
              <div className="panel flex-1 p-4 sm:p-6">
                <div className="flex items-center gap-2">
                  <IconShield className="h-4 w-4 text-amber" />
                  <h3 className="font-display text-[20px] text-ink">Key insights</h3>
                </div>
                <ul className="mt-3 space-y-2.5">
                  {[
                    `${activeTarget.name} exhibits ${activeTarget.flares.length} cataloged flare event(s) in the demo window.`,
                    `Odd/even transit depth discrepancy: ${activeTarget.transitGeometry.oddEvenSigma}σ (${activeTarget.transitGeometry.morphology}).`,
                    `Gaia DR3 astrometry reports RUWE = ${activeTarget.gaiaDr3.ruwe} (crowding ${activeTarget.gaiaDr3.crowding}).`,
                    `${activeTarget.vetting.filter((v: any) => v.status === "pass").length}/${activeTarget.vetting.length} automated vetting checks passed.`,
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2.5">
                      <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
                      <span className="text-[11.5px] leading-relaxed text-muted">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </div>

        {/* Detected flare events + transit validation */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Reveal>
            <div className="panel w-full overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 px-4 py-4 sm:px-5">
                <div className="min-w-0">
                  <h3 className="font-display text-[22px] text-ink">Detected flare events</h3>
                  <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                    Ranked by peak amplitude
                  </div>
                </div>
                <span className="badge shrink-0 border-line bg-white/[0.03] text-dim">{events.length} events</span>
              </div>
              <div className="w-full max-w-full overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line/60">
                      {["Event", "Time (d)", "Peak ΔF", "Duration", "Class", "Confidence"].map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-2.5 font-mono text-[8px] font-normal uppercase tracking-[0.14em] text-dim sm:px-5">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {events.slice(0, 6).map((e) => (
                      <tr key={e.id} className="transition-colors hover:bg-white/[0.025]">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[10.5px] text-ink sm:px-5">FL-{String(e.id).padStart(3, "0")}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[10.5px] text-muted sm:px-5">{e.day.toFixed(1)}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[10.5px] text-amber sm:px-5">{e.peak.toFixed(3)}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[10.5px] text-muted sm:px-5">{e.duration.toFixed(1)} h</td>
                        <td className="whitespace-nowrap px-4 py-3 sm:px-5">
                          <span
                            className={cn(
                              "badge",
                              e.cls === "X"
                                ? "border-amber/40 bg-amber/15 text-amber"
                                : e.cls === "M"
                                  ? "border-ember/30 bg-ember/10 text-ember"
                                  : "border-line bg-white/[0.03] text-muted",
                            )}
                          >
                            {e.cls}-class
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[10px] text-mint/80 sm:px-5">
                          {(e.confidence * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                    {events.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-5 py-10 text-center text-[12px] text-dim">
                          No events exceed the current threshold. Lower the threshold to reveal fainter activity.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="panel flex h-full w-full flex-col p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-[22px] text-ink">Transit validation</h3>
                  <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                    {activeTarget.name} · phased
                  </div>
                </div>
                <span className={cn("badge shrink-0", targetBadgeTone(activeTarget.status))}>
                  {activeTarget.statusLabel}
                </span>
              </div>
              <div className="mt-3">
                <LightCurve data={phased.data} model={phased.model} height={186} xLabel="Phase" yLabel="Flux" seed={8} xFormat={(t) => (t * 2 - 1).toFixed(1)} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line/60 pt-3">
                {[
                  { k: "Depth", v: `${activeTarget.depthPpm} ppm` },
                  { k: "SNR", v: String(activeTarget.snr) },
                  { k: "Odd/even", v: `${activeTarget.transitGeometry.oddEvenSigma}σ` },
                ].map((s) => (
                  <div key={s.k}>
                    <div className="font-mono text-[7.5px] uppercase tracking-[0.12em] text-dim">{s.k}</div>
                    <div className="mt-1 font-mono text-[10.5px] text-ink">{s.v}</div>
                  </div>
                ))}
              </div>
              <button onClick={() => navigate("explorer")} className="btn btn-quiet mt-4 w-full !py-2 text-[10.5px]">
                Inspect in planetary system <IconArrowRight className="h-3 w-3" />
              </button>
            </div>
          </Reveal>
        </div>

        {/* model card */}
        <Reveal delay={60}>
          <div className="panel mt-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[24px] text-ink">Model card · ExoNet v4.2</h3>
                <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
                  Gradient-boosted ensemble over detrended photometry, centroid motion and
                  stellar-activity covariates. Backend &amp; live ML inference are planned — this
                  interface currently runs on deterministic demonstration data.
                </p>
              </div>
              <span className="badge border-line bg-white/[0.03] text-dim">Released 2026-01</span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
              <div className="min-w-0">
                <div className="mb-3 flex items-center gap-2">
                  <IconWave className="h-3.5 w-3.5 text-mint" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                    Raw light curve
                  </span>
                </div>
                <div className="rounded-md border border-line/60 bg-void/40 p-2">
                  <LightCurve data={rawCurve} height={132} yMin={0.975} yMax={1.008} showDots={false} xLabel="" yLabel="Flux" seed={11} />
                </div>
              </div>

              <div>
                <div className="mb-3 font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                  Confusion matrix
                </div>
                <div className="grid grid-cols-[auto_repeat(3,1fr)] gap-1.5">
                  <div />
                  {["Qui", "Fla", "Sys"].map((l) => (
                    <div key={l} className="pb-1 text-center font-mono text-[8px] uppercase tracking-[0.1em] text-dim">
                      {l}
                    </div>
                  ))}
                  {[
                    ["Qui", [0.97, 0.02, 0.01]],
                    ["Fla", [0.03, 0.95, 0.02]],
                    ["Sys", [0.01, 0.04, 0.95]],
                  ].map(([label, vals]) => (
                    <div key={label as string} className="contents">
                      <div className="flex items-center pr-1 font-mono text-[8px] uppercase tracking-[0.1em] text-dim">
                        {label as string}
                      </div>
                      {(vals as number[]).map((v, i) => (
                        <div
                          key={i}
                          className="grid h-9 place-items-center rounded-[3px] border border-line/60 font-mono text-[9px] tabular"
                          style={{
                            background: `rgba(116,227,207,${0.04 + v * 0.18})`,
                            color: v > 0.5 ? "#e9f1f4" : "#617c8b",
                          }}
                        >
                          {v.toFixed(2)}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-center gap-2">
                  <IconInfo className="h-3.5 w-3.5 text-dim" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                    Limitations
                  </span>
                </div>
                <ul className="space-y-2">
                  {[
                    "Performance degrades for cadences below 30 min.",
                    "M-dwarf flares can mimic planetary transits.",
                    "Labels are human-curated and may carry bias.",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-2 text-[11px] leading-relaxed text-dim">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber/70" />
                      {t}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center gap-2 rounded-md border border-line/70 bg-panel-2/30 p-2.5">
                  <IconStar className="h-3.5 w-3.5 text-mint" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
                    Peer-reviewed · 12 citations
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-lg border border-mint/35 bg-void/95 px-4 py-2.5 font-mono text-[11px] text-mint shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
