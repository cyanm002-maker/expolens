import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  downloadTargetDossier,
  getContinuousCurve,
  getLightCurve,
  getOddEven,
  getPeriodogram,
  getTarget,
  runAnalysisStream,
} from "../api/client";
import type { PipelineStatus } from "../components/PipelineTelemetry";
import {
  TARGETS,
  generateContinuousLightCurve,
  generateLightCurve,
  generateOddEvenTransits,
  generatePeriodogram,
  getTargetByIdOrQuery,
} from "../data/targets";

export function useExoLensWorkbench({
  selectedTargetId,
  targets,
  onSelectTarget,
  onTargetUpdated,
}: {
  selectedTargetId: string;
  targets?: any[];
  onSelectTarget?: (id: string) => void;
  onTargetUpdated?: (record: any) => void;
}) {
  const catalogList = targets && targets.length > 0 ? targets : (TARGETS as any[]);
  const fallbackTarget = useMemo(
    () => catalogList.find((t) => t.id === selectedTargetId) || (TARGETS as any[]).find((t) => t.id === selectedTargetId) || catalogList[0] || TARGETS[0],
    [catalogList, selectedTargetId],
  );

  const [liveTarget, setLiveTarget] = useState<any | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);

  const activeTarget = liveTarget && liveTarget.id === selectedTargetId ? liveTarget : fallbackTarget;

  const [query, setQuery] = useState(activeTarget.name);
  const [mission, setMission] = useState(activeTarget.mission);
  const [quarter, setQuarter] = useState(activeTarget.quarter);
  const [pipelineStatus, setPipelineStatus] = useState<PipelineStatus>("idle");
  const [pipelineError, setPipelineError] = useState<string | undefined>(undefined);
  const [trialPeriod, setTrialPeriod] = useState<number>(activeTarget.period);
  const [periodDraft, setPeriodDraft] = useState(activeTarget.period.toFixed(5));
  const [toast, setToast] = useState("");

  const [liveLightCurve, setLiveLightCurve] = useState<{ cadences: any[]; bins: any[] } | null>(null);
  const [livePeriodogram, setLivePeriodogram] = useState<any[] | null>(null);
  const [liveOddEven, setLiveOddEven] = useState<any[] | null>(null);
  const [liveContinuous, setLiveContinuous] = useState<any[] | null>(null);

  const timersRef = useRef<number[]>([]);
  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };
  useEffect(() => clearTimers, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout((window as any).__exolensWorkbenchToast);
    (window as any).__exolensWorkbenchToast = window.setTimeout(() => setToast(""), 2800);
  }, []);

  // Load full TargetRecord + diagnostic curves when selected target changes
  useEffect(() => {
    let cancelled = false;
    setLiveLightCurve(null);
    setLivePeriodogram(null);
    setLiveOddEven(null);
    setLiveContinuous(null);

    (async () => {
      try {
        const record = await getTarget(selectedTargetId);
        if (cancelled) return;
        setLiveTarget(record);
        setBackendConnected(true);
        setQuery(record.name);
        setMission(record.mission);
        setQuarter(record.quarter);
        setTrialPeriod(record.period);
        setPeriodDraft(Number(record.period).toFixed(5));

        const [lc, pg, oe, cont] = await Promise.all([
          getLightCurve(record.id, record.period),
          getPeriodogram(record.id),
          getOddEven(record.id),
          getContinuousCurve(record.id),
        ]);
        if (cancelled) return;
        setLiveLightCurve(lc);
        setLivePeriodogram(pg);
        setLiveOddEven(oe);
        setLiveContinuous(cont);
      } catch {
        if (!cancelled) {
          setBackendConnected(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedTargetId]);

  // Sync local controls when fallback target changes while offline
  useEffect(() => {
    if (!backendConnected) {
      setQuery(fallbackTarget.name);
      setMission(fallbackTarget.mission);
      setQuarter(fallbackTarget.quarter);
      setTrialPeriod(fallbackTarget.period);
      setPeriodDraft(Number(fallbackTarget.period).toFixed(5));
    }
  }, [backendConnected, fallbackTarget]);

  // Re-fold light curve via backend when user nudges Trial Orbital Period
  useEffect(() => {
    if (!backendConnected) return;
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      try {
        const lc = await getLightCurve(activeTarget.id, trialPeriod);
        if (!cancelled) setLiveLightCurve(lc);
      } catch {
        // retain current curve if re-fold request fails
      }
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [activeTarget.id, backendConnected, trialPeriod]);

  const isAnalyzing = ["fetching", "detrending", "searching", "classifying"].includes(pipelineStatus);

  const handleRunAnalysis = useCallback(async () => {
    clearTimers();
    setPipelineError(undefined);
    setPipelineStatus("fetching");

    try {
      const record = await runAnalysisStream(
        { query: query.trim() || activeTarget.name, mission, quarter },
        (ev) => {
          if (
            ev.stage === "fetching" ||
            ev.stage === "detrending" ||
            ev.stage === "searching" ||
            ev.stage === "classifying"
          ) {
            setPipelineStatus(ev.stage);
          }
        },
      );

      setBackendConnected(true);
      setLiveTarget(record);
      onTargetUpdated?.(record);
      onSelectTarget?.(record.id);
      setQuery(record.name);
      setMission(record.mission);
      setQuarter(record.quarter);
      setTrialPeriod(record.period);
      setPeriodDraft(Number(record.period).toFixed(5));

      const [lc, pg, oe, cont] = await Promise.all([
        getLightCurve(record.id, record.period),
        getPeriodogram(record.id),
        getOddEven(record.id),
        getContinuousCurve(record.id),
      ]);
      setLiveLightCurve(lc);
      setLivePeriodogram(pg);
      setLiveOddEven(oe);
      setLiveContinuous(cont);

      setPipelineStatus("done");
      showToast(`Live analysis complete for ${record.name}`);
      timersRef.current = [window.setTimeout(() => setPipelineStatus("idle"), 2400)];
    } catch (err: any) {
      // If backend is completely unreachable, gracefully run local demo simulation; otherwise surface backend error
      const msg = err instanceof Error ? err.message : "Analysis failed";
      const looksOffline = msg.includes("Failed to fetch") || msg.includes("HTTP 502") || msg.includes("504");
      if (!looksOffline && backendConnected) {
        setPipelineError(msg);
        setPipelineStatus("error");
        showToast(msg);
        return;
      }

      const match = getTargetByIdOrQuery(query);
      setBackendConnected(false);
      setPipelineStatus("fetching");
      const schedule: { delay: number; fn: () => void }[] = [
        { delay: 650, fn: () => setPipelineStatus("detrending") },
        { delay: 1300, fn: () => setPipelineStatus("searching") },
        { delay: 1950, fn: () => setPipelineStatus("classifying") },
        {
          delay: 2600,
          fn: () => {
            onSelectTarget?.(match.id);
            setQuery(match.name);
            setTrialPeriod(match.period);
            setPeriodDraft(match.period.toFixed(5));
            setPipelineStatus("done");
            showToast(`Demo analysis complete for ${match.name} (backend offline)`);
          },
        },
        { delay: 4200, fn: () => setPipelineStatus("idle") },
      ];
      timersRef.current = schedule.map(({ delay, fn }) => window.setTimeout(fn, delay));
    }
  }, [activeTarget.name, backendConnected, mission, onSelectTarget, onTargetUpdated, quarter, query, showToast]);

  const handleExport = useCallback(
    async (fmt: "pdf" | "html" | "json" = "html") => {
      const file = await downloadTargetDossier(activeTarget, fmt, mission, quarter, trialPeriod);
      showToast(`Exported ${file}`);
    },
    [activeTarget, mission, quarter, showToast, trialPeriod],
  );

  const lightCurveData = useMemo(
    () => liveLightCurve ?? generateLightCurve(activeTarget, trialPeriod),
    [activeTarget, liveLightCurve, trialPeriod],
  );
  const periodogramData = useMemo(
    () => livePeriodogram ?? generatePeriodogram(activeTarget),
    [activeTarget, livePeriodogram],
  );
  const oddEvenData = useMemo(
    () => liveOddEven ?? generateOddEvenTransits(activeTarget),
    [activeTarget, liveOddEven],
  );
  const continuousData = useMemo(
    () => liveContinuous ?? generateContinuousLightCurve(activeTarget),
    [activeTarget, liveContinuous],
  );

  return {
    activeTarget,
    backendConnected,
    query,
    setQuery,
    mission,
    setMission,
    quarter,
    setQuarter,
    pipelineStatus,
    pipelineError,
    isAnalyzing,
    trialPeriod,
    setTrialPeriod,
    periodDraft,
    setPeriodDraft,
    toast,
    showToast,
    handleRunAnalysis,
    handleExport,
    lightCurveData,
    periodogramData,
    oddEvenData,
    continuousData,
  };
}
