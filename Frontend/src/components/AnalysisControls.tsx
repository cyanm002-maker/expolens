import { useMemo, useState } from "react";
import { MISSIONS, TARGETS } from "../data/targets";
import { cn } from "../utils/cn";
import { IconChevronDown, IconDownload, IconPlay, IconSearch } from "./Icons";

export function targetBadgeTone(status: string): string {
  if (status === "confirmed" || status === "verified" || status === "pass") {
    return "border-mint/30 bg-mint/[0.08] text-mint";
  }
  if (status === "fail") {
    return "border-ember/40 bg-ember/[0.12] text-ember";
  }
  if (status === "warn") {
    return "border-amber/35 bg-amber/[0.1] text-amber";
  }
  return "border-ice/35 bg-ice/[0.09] text-ice";
}

export function TargetCommandBar({
  query,
  onQueryChange,
  mission,
  onMissionChange,
  quarter,
  onQuarterChange,
  isAnalyzing,
  onRunAnalysis,
  onSelectTargetId,
  onExportDossier,
  targets,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  mission: string;
  onMissionChange: (m: string) => void;
  quarter: string;
  onQuarterChange: (q: string) => void;
  isAnalyzing: boolean;
  onRunAnalysis: () => void;
  onSelectTargetId: (id: string) => void;
  onExportDossier?: () => void;
  targets?: any[];
}) {
  const [showSuggestions, setShowSuggestions] = useState(false);

  const suggestionPool = targets && targets.length > 0 ? targets : TARGETS;

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suggestionPool;
    return suggestionPool.filter(
      (t: any) =>
        t.name.toLowerCase().includes(q) ||
        t.catalogId.toLowerCase().includes(q) ||
        t.mission.toLowerCase().includes(q),
    );
  }, [query, suggestionPool]);

  const baseOptions: string[] = (MISSIONS as Record<string, string[]>)[mission] || (MISSIONS as any).Kepler;
  const allOption = mission === "TESS" ? "All Sectors" : mission === "K2" ? "All Campaigns" : "All Quarters";
  const quarterOptions: string[] = baseOptions.includes(quarter) || !quarter
    ? [...baseOptions, allOption]
    : [quarter, ...baseOptions, allOption];
  const periodLabel = mission === "TESS" ? "Sector" : mission === "K2" ? "Campaign" : "Quarter";

  return (
    <section
      aria-label="Target analysis controls"
      className="panel grid min-w-0 grid-cols-1 gap-3 p-3.5 sm:p-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.65fr)_minmax(0,0.85fr)_auto]"
    >
      {/* Target search with autocomplete */}
      <div className="relative min-w-0">
        <label className="mono-label mb-1.5 block">Target · TIC / KIC / Star Name</label>
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
          <input
            type="text"
            value={query}
            placeholder="Kepler-10, TIC 278892590, TOI-700..."
            className="field !py-2.5 pl-9 pr-3 text-[12.5px]"
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setShowSuggestions(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isAnalyzing) onRunAnalysis();
            }}
          />
        </div>
        {showSuggestions && suggestions.length > 0 && (
          <div
            role="listbox"
            className="panel absolute left-0 right-0 top-full z-30 mt-1.5 max-h-60 overflow-y-auto p-1.5 shadow-2xl"
          >
            {suggestions.map((item: any) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={() => {
                  onQueryChange(item.name);
                  onSelectTargetId(item.id);
                  setShowSuggestions(false);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left transition hover:bg-white/[0.05]"
              >
                <span className="text-[12.5px] text-ink">{item.name}</span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-dim">
                  {item.catalogId} · {item.mission}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mission selector */}
      <div className="min-w-0">
        <label className="mono-label mb-1.5 block">Mission</label>
        <div className="relative">
          <select
            value={mission}
            onChange={(e) => {
              const next = e.target.value;
              onMissionChange(next);
              const nextOptions = (MISSIONS as Record<string, string[]>)[next] || [];
              if (nextOptions[0]) onQuarterChange(nextOptions[0]);
            }}
            aria-label="Mission"
            className="field appearance-none !py-2.5 pr-8 text-[12.5px]"
          >
            {Object.keys(MISSIONS).map((m) => (
              <option key={m} value={m} className="bg-abyss text-ink">
                {m}
              </option>
            ))}
          </select>
          <IconChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
        </div>
      </div>

      {/* Sector / Quarter / Campaign selector */}
      <div className="min-w-0">
        <label className="mono-label mb-1.5 block">{periodLabel}</label>
        <div className="relative">
          <select
            value={quarter}
            onChange={(e) => onQuarterChange(e.target.value)}
            aria-label="Sector or quarter"
            className="field appearance-none !py-2.5 pr-8 text-[12.5px]"
          >
            {quarterOptions.map((q) => (
              <option key={q} value={q} className="bg-abyss text-ink">
                {q}
              </option>
            ))}
          </select>
          <IconChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dim" />
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={onRunAnalysis}
          disabled={isAnalyzing}
          className={cn(
            "btn btn-primary h-[42px] flex-1 !px-4 text-[12px] lg:flex-none",
            isAnalyzing && "opacity-80",
          )}
        >
          <IconPlay className="h-3.5 w-3.5" />
          {isAnalyzing ? "Running…" : "Run analysis"}
        </button>
        {onExportDossier && (
          <button
            type="button"
            onClick={onExportDossier}
            title="Export JSON dossier"
            className="btn btn-quiet h-[42px] !px-3"
          >
            <IconDownload className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}
