import { useEffect, useMemo, useState } from "react";
import { LightCurve } from "../components/Charts";
import { ConfidenceMeter, Drawer, HZBadge, PlanetThumb } from "../components/ui";
import {
  IconArrowRight,
  IconDownload,
  IconFilter,
  IconGrid,
  IconSearch,
  IconX,
} from "../components/Icons";
import { CATALOG, HZ_LABEL, type CatalogEntry } from "../data/catalog";
import { PLANET_IMAGES } from "../data/images";
import { TARGETS } from "../data/targets";
import { buildPhasedTransit } from "../utils/random";
import { navigate } from "../router";
import { cn } from "../utils/cn";

type Filter = "all" | "confirmed" | "candidate" | "hz" | "terrestrial" | "giant";
type Sort = "confidence" | "period" | "radius" | "teq";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All objects" },
  { id: "confirmed", label: "Confirmed" },
  { id: "candidate", label: "Candidates" },
  { id: "hz", label: "Habitable zone" },
  { id: "terrestrial", label: "Terrestrial" },
  { id: "giant", label: "Giants" },
];

export default function Catalog({
  initialQuery,
  targets,
  onSelectTarget,
}: {
  initialQuery?: string;
  targets?: any[];
  onSelectTarget?: (id: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery ?? "");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("confidence");
  const [view, setView] = useState<"table" | "grid">("table");
  const [selected, setSelected] = useState<CatalogEntry | null>(null);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = CATALOG.filter((c) => {
      const matchQ =
        !q ||
        c.designation.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q);
      const matchF =
        filter === "all"
          ? true
          : filter === "confirmed"
            ? c.disposition === "Confirmed"
            : filter === "candidate"
              ? c.disposition === "Candidate"
              : filter === "hz"
                ? c.hz !== "outside"
                : filter === "terrestrial"
                  ? /terrestrial|super-earth|ocean/i.test(c.type)
                  : /jupiter|giant|neptune/i.test(c.type);
      return matchQ && matchF;
    });
    list = [...list].sort((a, b) => {
      if (sort === "period") return a.periodDays - b.periodDays;
      if (sort === "radius") return b.radiusEarth - a.radiusEarth;
      if (sort === "teq") return a.teqK - b.teqK;
      return b.confidence - a.confidence;
    });
    return list;
  }, [query, filter, sort]);

  const exportCsv = () => {
    const header = "designation,host,type,radius,period_days,teq_k,hz,disposition,confidence,mission,year,distance_ly\n";
    const rows = results
      .map((c) =>
        [c.designation, c.host, c.type, c.radiusLabel, c.periodDays, c.teqK, c.hz, c.disposition, c.confidence, c.mission, c.year, c.distanceLy]
          .map((v) => `"${v}"`)
          .join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "exolens-catalog.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-24 sm:px-8 lg:pt-28">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="eyebrow mb-4 flex items-center gap-3">
            <span className="h-px w-7 bg-mint/50" /> NASA Exoplanet Archive · Crossmatched
          </div>
          <h1 className="font-display text-[40px] leading-none text-ink sm:text-[52px]">Exoplanet Catalog</h1>
          <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-muted">
            Search confirmed planets, validated candidates and rejected signals. Every entry
            carries its detection provenance, equilibrium temperature and model confidence.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-line bg-panel/40 px-3 py-2">
            <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
              {results.length} of 6,412 objects
            </span>
          </div>
          <button onClick={exportCsv} className="btn btn-ghost !py-2 text-[11.5px]">
            <IconDownload className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* toolbar */}
      <div className="panel mt-8 flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search designation, host star or planet type…"
            className="field !py-2 pl-9 pr-9 text-[12px]"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-dim transition hover:text-ink" aria-label="Clear search">
              <IconX className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => (
            <button key={f.id} data-active={filter === f.id} onClick={() => setFilter(f.id)} className="chip">
              {f.id === "all" && <IconFilter className="h-3 w-3" />}
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="field !w-auto !py-2 pr-8 text-[11px]"
            aria-label="Sort results"
          >
            <option value="confidence">Sort: confidence</option>
            <option value="period">Sort: period</option>
            <option value="radius">Sort: radius</option>
            <option value="teq">Sort: temperature</option>
          </select>
          <div className="seg">
            <button data-active={view === "table"} onClick={() => setView("table")} aria-label="Table view">
              List
            </button>
            <button data-active={view === "grid"} onClick={() => setView("grid")} aria-label="Grid view">
              <IconGrid className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* results */}
      {results.length === 0 ? (
        <div className="panel mt-4 flex flex-col items-center justify-center gap-3 py-20 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-full border border-line text-dim">
            <IconSearch className="h-5 w-5" />
          </span>
          <p className="text-[13px] text-muted">No objects match “{query}” with the current filters.</p>
          <button onClick={() => { setQuery(""); setFilter("all"); }} className="btn btn-quiet !py-2 text-[11px]">
            Reset filters
          </button>
        </div>
      ) : view === "table" ? (
        <div className="panel mt-4 w-full overflow-hidden">
          <div className="w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line/70 bg-panel-2/30">
                  {["Designation", "Host star", "Type", "Radius", "Period", "Teq", "Habitable zone", "Confidence", "Disposition"].map((h) => (
                    <th key={h} className="px-4 py-3 font-mono text-[8.5px] font-normal uppercase tracking-[0.16em] text-dim">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {results.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelected(row)}
                    className="group cursor-pointer transition-colors hover:bg-white/[0.025]"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <PlanetThumb src={PLANET_IMAGES[row.image]} size={30} />
                        <span className="text-[12.5px] text-ink transition group-hover:text-mint">{row.designation}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[11.5px] text-muted">{row.host}</td>
                    <td className="px-4 py-3 font-mono text-[9.5px] uppercase tracking-[0.08em] text-dim">{row.type}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">{row.radiusLabel}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">{row.periodDays} d</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">{row.teqK} K</td>
                    <td className="px-4 py-3"><HZBadge status={row.hz} /></td>
                    <td className="px-4 py-3"><ConfidenceMeter value={row.confidence} /></td>
                    <td className="px-4 py-3">
                      <span className={cn("badge", row.disposition === "Confirmed" ? "border-mint/25 bg-mint/[0.07] text-mint" : "border-amber/25 bg-amber/[0.07] text-amber")}>
                        {row.disposition}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-line/60 px-4 py-3">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
              {results.length} results · sorted by {sort}
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-dim">
              Archive snapshot 2026-02-11
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((row) => (
            <button
              key={row.id}
              onClick={() => setSelected(row)}
              className="panel panel-hover group overflow-hidden text-left"
            >
              <div className="relative h-[168px] overflow-hidden border-b border-line/60">
                <img src={PLANET_IMAGES[row.image]} alt={row.designation} className="absolute inset-0 h-full w-full object-contain transition-transform duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_25%,rgba(4,8,14,0.8)_100%)]" />
                <div className="absolute left-3 top-3 flex gap-2">
                  <HZBadge status={row.hz} />
                </div>
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/95 to-transparent p-4">
                  <div className="font-display text-[22px] leading-none text-ink">{row.designation}</div>
                  <div className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">
                    {row.host} · {row.mission} {row.year}
                  </div>
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-dim">{row.type}</span>
                  <ConfidenceMeter value={row.confidence} />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line/60 pt-3">
                  {[
                    { k: "Radius", v: row.radiusLabel },
                    { k: "Period", v: `${row.periodDays} d` },
                    { k: "Teq", v: `${row.teqK} K` },
                  ].map((s) => (
                    <div key={s.k}>
                      <div className="font-mono text-[7.5px] uppercase tracking-[0.12em] text-dim">{s.k}</div>
                      <div className="mt-1 font-mono text-[10px] text-ink">{s.v}</div>
                    </div>
                  ))}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-[12px] border border-line bg-panel/40 p-4">
        <IconFilter className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dim" />
        <p className="text-[10.5px] leading-relaxed text-dim">
          Demonstration catalogue. Values are illustrative of published mission data and are not
          intended for scientific citation. Habitable-zone status reflects instellation only.
        </p>
      </div>

      <CandidateDrawer
        entry={selected}
        onClose={() => setSelected(null)}
        onOpenAnalysis={(entry) => {
          const normalized = entry.designation.toLowerCase().replace(/\s+/g, "");
          const pool = targets && targets.length > 0 ? targets : (TARGETS as any[]);
          const match = pool.find(
            (t: any) =>
              t.name.toLowerCase().replace(/\s+/g, "") === normalized ||
              t.name.toLowerCase().includes(entry.host.toLowerCase()),
          );
          if (match && onSelectTarget) onSelectTarget(match.id);
          navigate("analysis");
        }}
      />
    </div>
  );
}

function CandidateDrawer({
  entry,
  onClose,
  onOpenAnalysis,
}: {
  entry: CatalogEntry | null;
  onClose: () => void;
  onOpenAnalysis: (entry: CatalogEntry) => void;
}) {
  const phased = useMemo(() => buildPhasedTransit(entry ? entry.id.length * 13 + 3 : 7, 0.012), [entry]);
  return (
    <Drawer open={!!entry} onClose={onClose} label={entry?.designation ?? "Candidate details"}>
      {entry && (
        <div>
          <div className="relative h-[260px] overflow-hidden border-b border-line/60">
            <img src={PLANET_IMAGES[entry.image]} alt={entry.designation} className="absolute inset-0 h-full w-full object-contain" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,transparent_25%,rgba(4,8,14,0.88)_100%)]" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void via-void/70 to-transparent p-6 pt-16">
              <div className="flex flex-wrap items-center gap-2">
                <HZBadge status={entry.hz} />
                <span className="badge border-line bg-white/[0.05] text-muted">{entry.disposition}</span>
                <span className="badge border-line bg-white/[0.05] text-dim">{entry.mission} · {entry.year}</span>
              </div>
              <h2 className="mt-3 font-display text-[40px] leading-none text-ink">{entry.designation}</h2>
              <div className="mt-2 font-mono text-[9px] uppercase tracking-[0.16em] text-dim">
                {entry.host} · {entry.distanceLy} ly · {entry.type}
              </div>
            </div>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {[
                { k: "Radius", v: entry.radiusLabel },
                { k: "Period", v: `${entry.periodDays} d` },
                { k: "Teq", v: `${entry.teqK} K` },
                { k: "Habitable zone", v: HZ_LABEL[entry.hz] },
                { k: "Distance", v: `${entry.distanceLy} ly` },
                { k: "Confidence", v: `${Math.round(entry.confidence * 100)}%` },
              ].map((s) => (
                <div key={s.k} className="rounded-md border border-line/70 bg-panel-2/30 p-3">
                  <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-dim">{s.k}</div>
                  <div className="mt-1.5 font-mono text-[11.5px] text-ink">{s.v}</div>
                </div>
              ))}
            </div>

            <p className="mt-5 text-[12.5px] leading-relaxed text-muted">{entry.summary}</p>

            <div className="mt-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-[20px] text-ink">Phased transit</h3>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">42 epochs</span>
              </div>
              <div className="mt-2 rounded-md border border-line/60 bg-void/40 p-2">
                <LightCurve data={phased.data} model={phased.model} height={190} xLabel="Phase" yLabel="Flux" seed={6} xFormat={(t) => (t * 2 - 1).toFixed(1)} />
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2">
              <button onClick={() => navigate("explorer")} className="btn btn-primary !py-2 text-[11.5px]">
                Analyse in orrery <IconArrowRight className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => onOpenAnalysis(entry)} className="btn btn-quiet !py-2 text-[11.5px]">
                Stellar analysis
              </button>
            </div>

            <div className="mt-6 border-t border-line/60 pt-4">
              <div className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">Provenance</div>
              <dl className="mt-2 divide-y divide-line/50">
                {[
                  ["Detection method", entry.mission === "HARPS" || entry.mission === "ESPRESSO" || entry.mission === "ELODIE" ? "Radial velocity" : "Transit photometry"],
                  ["Discovery year", String(entry.year)],
                  ["Host star", entry.host],
                  ["Data release", "ExoLens DR4 · 2026"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-2">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-dim">{k}</dt>
                    <dd className="font-mono text-[10.5px] text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}
