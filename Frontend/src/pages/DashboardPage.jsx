import { useEffect, useMemo, useState } from 'react';
import { BrandMark } from '../components/BrandMark';
import {
  CatalogIcon,
  ChevronDownIcon,
  CopilotIcon,
  DownloadIcon,
  LogOutIcon,
  MenuIcon,
  OverviewIcon,
  PlayIcon,
  SearchIcon,
  SendIcon,
  SignalIcon,
  StellarIcon,
  VettingIcon,
} from '../components/Icons';
import { LightCurveChart } from '../components/LightCurveChart';
import { PeriodogramChart } from '../components/PeriodogramChart';
import {
  MISSIONS,
  TARGETS,
  generateLightCurve,
  generatePeriodogram,
  getTargetByIdOrQuery,
} from '../data/targets';
import './DashboardPage.css';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: OverviewIcon },
  { id: 'diagnostics', label: 'Signal diagnostics', icon: SignalIcon },
  { id: 'vetting', label: 'Vetting checks', icon: VettingIcon },
  { id: 'stellar', label: 'Stellar context', icon: StellarIcon },
  { id: 'catalog', label: 'Candidate catalog', icon: CatalogIcon },
  { id: 'copilot', label: 'Copilot', icon: CopilotIcon },
];

function buildCopilotReply(target, question) {
  const q = question.toLowerCase();
  if (q.includes('period') || q.includes('orbit')) {
    return `${target.name} exhibits a best BLS orbital period of ${target.period} ± ${target.periodErr} d with a transit duration of ${target.durationHours} h. You can nudge the trial period on Overview to verify how quickly the folded dip smears out.`;
  }
  if (q.includes('false positive') || q.includes('binary') || q.includes('vet')) {
    const failed = target.vetting.filter((v) => v.status !== 'pass').length;
    return `${target.name} is classified as "${target.classification}" (${target.confidence}% confidence, EB probability ${target.ebProb}%). ${
      failed === 0
        ? 'All 6 automated vetting tests passed cleanly.'
        : `${failed} vetting check(s) require closer inspection — open Vetting checks for details.`
    }`;
  }
  if (q.includes('habit') || q.includes('temp') || q.includes('star')) {
    return `${target.name} orbits a ${target.stellar.spectralType} host star (Teff ${target.stellar.teffK} K, R★ ${target.stellar.radiusSolar} R☉) at ${target.stellar.semiMajorAu} AU. Estimated equilibrium temperature is ${target.eqTempK.toLocaleString()} ± ${target.eqTempErr} K (HZ bounds: ${target.stellar.hzInnerAu}–${target.stellar.hzOuterAu} AU).`;
  }
  return `${target.name} (${target.catalogId}): ${target.summary} Key metrics — Period ${target.period} d, Depth ${target.depthPpm} ppm, Radius ${target.radiusEarth} R⊕, SNR ${target.snr}.`;
}

export function DashboardPage({
  user,
  selectedTargetId,
  onSelectTarget,
  onLogout,
  onNavigate,
}) {
  const activeTarget = useMemo(
    () => TARGETS.find((t) => t.id === selectedTargetId) || TARGETS[0],
    [selectedTargetId]
  );

  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Control bar state
  const [query, setQuery] = useState(activeTarget.name);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mission, setMission] = useState(activeTarget.mission);
  const [quarter, setQuarter] = useState(activeTarget.quarter);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Trial period state (supports live phase-smearing!)
  const [trialPeriod, setTrialPeriod] = useState(activeTarget.period);
  const [periodDraft, setPeriodDraft] = useState(activeTarget.period.toFixed(5));

  // Catalog filters
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState('all');

  // Copilot chat state
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'assistant',
      text: `Ready to inspect ${activeTarget.name} (${activeTarget.catalogId}). Ask about orbital period stability, false-positive checks, or host star context.`,
    },
  ]);
  const [chatInput, setChatInput] = useState('');

  // Toast notification
  const [toast, setToast] = useState('');

  useEffect(() => {
    setQuery(activeTarget.name);
    setMission(activeTarget.mission);
    setQuarter(activeTarget.quarter);
    setTrialPeriod(activeTarget.period);
    setPeriodDraft(activeTarget.period.toFixed(5));
    setChatMessages([
      {
        role: 'assistant',
        text: `Loaded ${activeTarget.name} (${activeTarget.catalogId}). Ask about its orbital period, vetting checks, or stellar environment.`,
      },
    ]);
  }, [activeTarget]);

  const showToast = (msg) => {
    setToast(msg);
    window.clearTimeout(window.__exolensToast);
    window.__exolensToast = window.setTimeout(() => setToast(''), 2800);
  };

  const lightCurve = useMemo(
    () => generateLightCurve(activeTarget, trialPeriod),
    [activeTarget, trialPeriod]
  );

  const periodogram = useMemo(
    () => generatePeriodogram(activeTarget),
    [activeTarget]
  );

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TARGETS;
    return TARGETS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.catalogId.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredCatalog = useMemo(() => {
    return TARGETS.filter((t) => {
      const matchesFilter =
        catalogFilter === 'all' || t.status === catalogFilter;
      const q = catalogSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.catalogId.toLowerCase().includes(q) ||
        t.mission.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [catalogFilter, catalogSearch]);

  const quarterOptions = MISSIONS[mission] || MISSIONS.Kepler;
  const periodStep =
    activeTarget.period >= 20 ? 0.05 : activeTarget.period >= 5 ? 0.005 : 0.001;
  const isPeriodDetuned =
    Math.abs(trialPeriod - activeTarget.period) > activeTarget.period * 0.0005;

  const handleRunAnalysis = () => {
    const match = getTargetByIdOrQuery(query);
    setIsAnalyzing(true);
    setShowSuggestions(false);
    window.setTimeout(() => {
      onSelectTarget(match.id);
      setQuery(match.name);
      setTrialPeriod(match.period);
      setPeriodDraft(match.period.toFixed(5));
      setIsAnalyzing(false);
      showToast(`Analysis updated for ${match.name}`);
    }, 500);
  };

  const handleStepPeriod = (delta) => {
    const next = Math.max(0.1, Number((trialPeriod + delta).toFixed(5)));
    setTrialPeriod(next);
    setPeriodDraft(next.toFixed(5));
  };

  const handleCommitPeriodInput = () => {
    const parsed = Number.parseFloat(periodDraft);
    if (Number.isFinite(parsed) && parsed > 0.05) {
      setTrialPeriod(parsed);
      setPeriodDraft(parsed.toFixed(5));
    } else {
      setPeriodDraft(trialPeriod.toFixed(5));
    }
  };

  const handleExportDossier = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      source: 'ExoLens Frontend Demo (Simulated Data)',
      target: activeTarget.name,
      catalogId: activeTarget.catalogId,
      mission,
      quarter,
      classification: {
        label: activeTarget.classification,
        confidencePercent: activeTarget.confidence,
        ebProbabilityPercent: activeTarget.ebProb,
        otherProbabilityPercent: activeTarget.otherProb,
      },
      parameters: {
        orbitalPeriodDays: activeTarget.period,
        trialPeriodDays: trialPeriod,
        transitDepthPpm: activeTarget.depthPpm,
        transitDurationHours: activeTarget.durationHours,
        estimatedRadiusEarth: activeTarget.radiusEarth,
        equilibriumTempK: activeTarget.eqTempK,
      },
      vettingChecks: activeTarget.vetting,
      stellarContext: activeTarget.stellar,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeTarget.id}-dossier.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${activeTarget.id}-dossier.json`);
  };

  const handleSendChat = (promptText) => {
    const text = (promptText ?? chatInput).trim();
    if (!text) return;
    setChatMessages((prev) => [
      ...prev,
      { role: 'user', text },
      { role: 'assistant', text: buildCopilotReply(activeTarget, text) },
    ]);
    setChatInput('');
  };

  const hzPositionPct = useMemo(() => {
    const { semiMajorAu, hzInnerAu, hzOuterAu } = activeTarget.stellar;
    const min = hzInnerAu * 0.25;
    const max = hzOuterAu * 1.45;
    const clamped = Math.max(min, Math.min(max, semiMajorAu));
    return ((clamped - min) / (max - min)) * 100;
  }, [activeTarget]);

  const planetBarWidth =
    activeTarget.status === 'warn'
      ? Math.max(0, 100 - activeTarget.ebProb - activeTarget.otherProb)
      : activeTarget.confidence;

  return (
    <div className="dash-shell">
      <div
        className={`dash-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`dash-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="dash-sidebar-brand">
          <button
            type="button"
            className="dash-brand-btn"
            onClick={() => onNavigate('/')}
            title="Go to ExoLens home"
          >
            <BrandMark size={30} />
          </button>
        </div>

        <div className="dash-nav-group">
          <div className="dash-nav-heading">Workspace</div>
          <nav className="dash-nav-list" aria-label="Workspace sections">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`dash-nav-item ${activeTab === id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(id);
                  setSidebarOpen(false);
                }}
              >
                <Icon width={16} height={16} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="dash-sidebar-bottom">
          <div className="active-target-block">
            <span className="eyebrow" style={{ fontSize: '0.62rem' }}>
              Active Target
            </span>
            <span className="active-target-name">{activeTarget.name}</span>
            <span className="active-target-id">
              {activeTarget.catalogId} &nbsp;/&nbsp; {activeTarget.quarterShort}
            </span>
          </div>

          <div className="sidebar-user-row">
            <div className="sidebar-user-meta">
              <span className="sidebar-user-name">
                {user ? user.name : 'Guest observer'}
              </span>
              <span className="sidebar-user-role">
                {user ? user.role : 'Not signed in'}
              </span>
            </div>
            {user ? (
              <button
                type="button"
                className="sidebar-icon-btn"
                title="Sign out"
                aria-label="Sign out"
                onClick={() => {
                  onLogout();
                  onNavigate('/login');
                }}
              >
                <LogOutIcon width={14} height={14} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.72rem' }}
                onClick={() => onNavigate('/login')}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="dash-content-wrap">
        <header className="dash-topbar">
          <div className="dash-topbar-left">
            <button
              type="button"
              className="dash-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <MenuIcon width={16} height={16} />
            </button>

            <div className="dash-breadcrumb">
              <span className="eyebrow dash-breadcrumb-prefix">
                Research Workspace
              </span>
              <span className="dash-breadcrumb-sep">/</span>
              <span className="dash-breadcrumb-current">
                Exoplanet detection
              </span>
            </div>
          </div>

          <div className="dash-topbar-right">
            <span className="status-pill status-pill--simulated">
              <span className="dot" />
              Simulated Data
            </span>
            <button
              type="button"
              className="btn btn-secondary dash-export-btn"
              onClick={handleExportDossier}
            >
              <DownloadIcon width={14} height={14} />
              Export dossier
            </button>
          </div>
        </header>

        <main className="dash-main">
          {/* Active Target Header */}
          <div className="target-header">
            <div>
              <div className="eyebrow eyebrow-accent">
                Observation &nbsp;/&nbsp; {activeTarget.catalogId}
              </div>
              <h1 className="target-title">{activeTarget.name}</h1>
              <p className="target-subtitle">
                Transit candidate analysis · {mission} {quarter}
              </p>
            </div>
            <span className={`status-pill status-pill--${activeTarget.status}`}>
              <span className="dot" />
              {activeTarget.statusLabel}
            </span>
          </div>

          {/* Query Control Bar */}
          <section className="control-bar" aria-label="Target query controls">
            <div className="control-field control-field--target">
              <span className="control-field-label">
                Target · TIC ID / KIC ID / Star Name
              </span>
              <div className="control-input-row">
                <SearchIcon width={15} height={15} />
                <input
                  type="text"
                  value={query}
                  placeholder="Search Kepler-10, TIC 278892590..."
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRunAnalysis();
                  }}
                />
              </div>

              {showSuggestions && suggestions.length > 0 && (
                <div className="search-suggestions" role="listbox">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="suggestion-item"
                      onMouseDown={() => {
                        setQuery(item.name);
                        onSelectTarget(item.id);
                        setShowSuggestions(false);
                      }}
                    >
                      <span>{item.name}</span>
                      <span>
                        {item.catalogId} · {item.mission}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="control-field">
              <span className="control-field-label">Mission</span>
              <div className="control-select-wrap">
                <select
                  value={mission}
                  onChange={(e) => {
                    const nextMission = e.target.value;
                    setMission(nextMission);
                    setQuarter(MISSIONS[nextMission][0]);
                  }}
                  aria-label="Mission"
                >
                  {Object.keys(MISSIONS).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <span className="control-select-caret">
                  <ChevronDownIcon width={14} height={14} />
                </span>
              </div>
            </div>

            <div className="control-field">
              <span className="control-field-label">
                {mission === 'TESS'
                  ? 'Sector'
                  : mission === 'K2'
                  ? 'Campaign'
                  : 'Quarter'}
              </span>
              <div className="control-select-wrap">
                <select
                  value={quarter}
                  onChange={(e) => setQuarter(e.target.value)}
                  aria-label="Observing quarter or sector"
                >
                  {quarterOptions.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
                <span className="control-select-caret">
                  <ChevronDownIcon width={14} height={14} />
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary run-btn"
              onClick={handleRunAnalysis}
              disabled={isAnalyzing}
            >
              <PlayIcon width={13} height={13} className={isAnalyzing ? 'spin' : ''} />
              {isAnalyzing ? 'Analyzing...' : 'Run analysis'}
            </button>
          </section>

          {/* View 1: Overview (matches reference screenshot closely) */}
          {activeTab === 'overview' && (
            <section className="overview-grid">
              <article className="panel-card">
                <div className="panel-card-head">
                  <div>
                    <div className="eyebrow eyebrow-accent">
                      01 / Transit Signal
                    </div>
                    <h2 className="panel-title">Phase-folded light curve</h2>
                  </div>
                  <span className="micro-tag">Best BLS period</span>
                </div>

                <div className="chart-meta-row">
                  <span className="eyebrow">Relative Flux / ppm</span>
                  <div className="chart-legend">
                    <span className="legend-item">
                      <span className="legend-dot-muted" />
                      Cadences
                    </span>
                    <span className="legend-item">
                      <span className="legend-dot-active" />
                      Phase bins
                    </span>
                    <span className="legend-item">
                      <span className="legend-line" />
                      Binned profile
                    </span>
                  </div>
                </div>

                <LightCurveChart
                  cadences={lightCurve.cadences}
                  bins={lightCurve.bins}
                  height={250}
                />

                <div className="trial-bar">
                  <div>
                    <div className="eyebrow">Trial Period</div>
                    <p className="trial-desc">
                      {isPeriodDetuned
                        ? `Detuned from best fit (${activeTarget.period} d) — transit profile is shifted.`
                        : 'Adjust the period to test whether the transit holds.'}
                    </p>
                  </div>

                  <div className="period-stepper">
                    {isPeriodDetuned && (
                      <button
                        type="button"
                        className="reset-period-btn"
                        onClick={() => {
                          setTrialPeriod(activeTarget.period);
                          setPeriodDraft(activeTarget.period.toFixed(5));
                        }}
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => handleStepPeriod(-periodStep)}
                      aria-label="Decrease trial period"
                    >
                      −
                    </button>
                    <label className="period-display" aria-label="Trial period in days">
                      <input
                        type="text"
                        value={periodDraft}
                        onChange={(e) => setPeriodDraft(e.target.value)}
                        onBlur={handleCommitPeriodInput}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitPeriodInput();
                        }}
                      />
                      <span>d</span>
                    </label>
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() => handleStepPeriod(periodStep)}
                      aria-label="Increase trial period"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="chart-footer-meta">
                  <span>
                    {mission} {activeTarget.quarterShort} · Demo Sampling
                  </span>
                  <span>Transit centered at φ = 0</span>
                </div>
              </article>

              <div className="right-stack">
                <article className="panel-card">
                  <div className="panel-card-head">
                    <span className="eyebrow eyebrow-accent">
                      02 / Classification
                    </span>
                    <span className="micro-tag">Demo model</span>
                  </div>

                  <div className="classification-row">
                    <span className="classification-label">
                      {activeTarget.classification}
                    </span>
                    <span
                      className={`classification-score ${
                        activeTarget.status === 'warn' ? 'warn' : ''
                      }`}
                    >
                      {activeTarget.confidence}%
                    </span>
                  </div>

                  <div className="confidence-bar" role="img" aria-label="Classification probability breakdown">
                    <span
                      className="confidence-seg-planet"
                      style={{ width: `${planetBarWidth}%` }}
                    />
                    <span
                      className="confidence-seg-eb"
                      style={{ width: `${activeTarget.ebProb}%` }}
                    />
                    <span
                      className="confidence-seg-other"
                      style={{ width: `${activeTarget.otherProb}%` }}
                    />
                  </div>

                  <div className="classification-foot">
                    <span>Calibrated confidence</span>
                    <span>
                      EB {activeTarget.ebProb}% · Other {activeTarget.otherProb}%
                    </span>
                  </div>
                </article>

                <article className="panel-card">
                  <span className="eyebrow eyebrow-accent">
                    03 / Derived Parameters
                  </span>

                  <div className="params-list">
                    <div className="param-row">
                      <span className="param-key">Orbital period</span>
                      <span className="param-val">
                        {activeTarget.period} ± {activeTarget.periodErr} d
                      </span>
                    </div>
                    <div className="param-row">
                      <span className="param-key">Transit depth</span>
                      <span className="param-val">
                        {activeTarget.depthPpm} ± {activeTarget.depthErr} ppm
                      </span>
                    </div>
                    <div className="param-row">
                      <span className="param-key">Transit duration</span>
                      <span className="param-val">
                        {activeTarget.durationHours} ± {activeTarget.durationErr} h
                      </span>
                    </div>
                    <div className="param-row">
                      <span className="param-key">Estimated radius</span>
                      <span className="param-val">
                        {activeTarget.radiusEarth} ± {activeTarget.radiusErr} R⊕
                      </span>
                    </div>
                    <div className="param-row">
                      <span className="param-key">Equilibrium temperature</span>
                      <span className="param-val">
                        {activeTarget.eqTempK.toLocaleString()} ±{' '}
                        {activeTarget.eqTempErr} K
                      </span>
                    </div>
                  </div>

                  <p className="param-footnote">
                    Temperature assumes zero albedo and full redistribution.
                  </p>
                </article>
              </div>
            </section>
          )}

          {/* View 2: Signal Diagnostics */}
          {activeTab === 'diagnostics' && (
            <>
              <div className="stats-4-grid">
                <div className="stat-card">
                  <div className="eyebrow">BLS SNR</div>
                  <div className="stat-card-value">{activeTarget.snr}</div>
                  <div className="stat-card-sub">Threshold: 7.1</div>
                </div>
                <div className="stat-card">
                  <div className="eyebrow">Peak Period</div>
                  <div className="stat-card-value">{activeTarget.period} d</div>
                  <div className="stat-card-sub">± {activeTarget.periodErr} d</div>
                </div>
                <div className="stat-card">
                  <div className="eyebrow">Transit Depth</div>
                  <div className="stat-card-value">
                    {activeTarget.depthPpm} ppm
                  </div>
                  <div className="stat-card-sub">Box-fit mean depth</div>
                </div>
                <div className="stat-card">
                  <div className="eyebrow">Duration</div>
                  <div className="stat-card-value">
                    {activeTarget.durationHours} h
                  </div>
                  <div className="stat-card-sub">Ingress to egress</div>
                </div>
              </div>

              <article className="panel-card">
                <div className="panel-card-head">
                  <div>
                    <div className="eyebrow eyebrow-accent">
                      01 / Period Search
                    </div>
                    <h2 className="panel-title">BLS Power Spectrum</h2>
                  </div>
                  <span className="micro-tag">Normalized power</span>
                </div>
                <div style={{ marginTop: '1rem' }}>
                  <PeriodogramChart
                    data={periodogram}
                    bestPeriod={activeTarget.period}
                  />
                </div>
                <div className="chart-footer-meta">
                  <span>Dominant spike at {activeTarget.period} d</span>
                  <span>Sub-harmonic checked at 0.5× period</span>
                </div>
              </article>
            </>
          )}

          {/* View 3: Vetting Checks */}
          {activeTab === 'vetting' && (
            <article className="panel-card">
              <div className="panel-card-head">
                <div>
                  <div className="eyebrow eyebrow-accent">
                    01 / Automated Diagnostics
                  </div>
                  <h2 className="panel-title">Astrophysical vetting checks</h2>
                </div>
                <span className={`status-pill status-pill--${activeTarget.status}`}>
                  <span className="dot" />
                  {activeTarget.vetting.filter((v) => v.status === 'pass').length}
                  /{activeTarget.vetting.length} passed
                </span>
              </div>

              <div className="vetting-list">
                {activeTarget.vetting.map((check) => (
                  <div key={check.name} className="vetting-item">
                    <div className="vetting-item-head">
                      <span className="vetting-item-title">{check.name}</span>
                      <span
                        className={`status-pill status-pill--${
                          check.status === 'pass'
                            ? 'confirmed'
                            : check.status === 'fail'
                            ? 'fail'
                            : 'warn'
                        }`}
                      >
                        {check.label}
                      </span>
                    </div>
                    <p>{check.detail}</p>
                  </div>
                ))}
              </div>
            </article>
          )}

          {/* View 4: Stellar Context */}
          {activeTab === 'stellar' && (
            <section className="overview-grid">
              <article className="panel-card">
                <div className="panel-card-head">
                  <div>
                    <div className="eyebrow eyebrow-accent">
                      01 / Orbital Zone
                    </div>
                    <h2 className="panel-title">Habitable zone context</h2>
                  </div>
                  <span className="micro-tag">
                    {activeTarget.stellar.spectralType} Host
                  </span>
                </div>

                <div className="hz-track" aria-label="Relative position inside habitable zone">
                  <span
                    className="hz-marker"
                    style={{ left: `${hzPositionPct}%` }}
                    title={`${activeTarget.name}: ${activeTarget.stellar.semiMajorAu} AU`}
                  />
                </div>
                <div className="chart-footer-meta" style={{ borderTop: 'none', paddingTop: 0 }}>
                  <span>Inner hot zone</span>
                  <span style={{ color: 'var(--accent-primary)' }}>
                    HZ {activeTarget.stellar.hzInnerAu}–
                    {activeTarget.stellar.hzOuterAu} AU
                  </span>
                  <span>Outer cold zone</span>
                </div>

                <p className="target-subtitle" style={{ marginTop: '1.25rem' }}>
                  {activeTarget.summary}
                </p>
                <p className="mono" style={{ marginTop: '0.75rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {activeTarget.coords}
                </p>
              </article>

              <article className="panel-card">
                <span className="eyebrow eyebrow-accent">
                  02 / Host Star Telemetry
                </span>
                <div className="params-list">
                  <div className="param-row">
                    <span className="param-key">Effective temp</span>
                    <span className="param-val">
                      {activeTarget.stellar.teffK.toLocaleString()} K
                    </span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Stellar radius</span>
                    <span className="param-val">
                      {activeTarget.stellar.radiusSolar} R☉
                    </span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Stellar mass</span>
                    <span className="param-val">
                      {activeTarget.stellar.massSolar} M☉
                    </span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Surface gravity (log g)</span>
                    <span className="param-val">{activeTarget.stellar.logG}</span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Metallicity [Fe/H]</span>
                    <span className="param-val">
                      {activeTarget.stellar.metallicity}
                    </span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Distance</span>
                    <span className="param-val">
                      {activeTarget.stellar.distanceLy} ly
                    </span>
                  </div>
                  <div className="param-row">
                    <span className="param-key">Apparent mag</span>
                    <span className="param-val">
                      {activeTarget.stellar.magnitude}
                    </span>
                  </div>
                </div>
              </article>
            </section>
          )}

          {/* View 5: Candidate Catalog */}
          {activeTab === 'catalog' && (
            <article className="panel-card">
              <div className="panel-card-head">
                <div>
                  <div className="eyebrow eyebrow-accent">
                    01 / Target Registry
                  </div>
                  <h2 className="panel-title">Candidate catalog</h2>
                </div>
                <span className="micro-tag">
                  {filteredCatalog.length} targets
                </span>
              </div>

              <div className="catalog-toolbar">
                <input
                  type="text"
                  className="catalog-search"
                  placeholder="Filter by name, ID, or mission..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                />
                <div className="filter-pills">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'confirmed', label: 'Confirmed' },
                    { id: 'review', label: 'Needs review' },
                    { id: 'warn', label: 'Likely EB' },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      className={`filter-pill ${
                        catalogFilter === pill.id ? 'active' : ''
                      }`}
                      onClick={() => setCatalogFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="table-wrap">
                <table className="catalog-table">
                  <thead>
                    <tr>
                      <th>Target</th>
                      <th>Catalog ID</th>
                      <th>Mission</th>
                      <th>Period</th>
                      <th>Depth</th>
                      <th>Radius</th>
                      <th>Confidence</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCatalog.map((t) => (
                      <tr
                        key={t.id}
                        className={t.id === activeTarget.id ? 'selected' : ''}
                        onClick={() => {
                          onSelectTarget(t.id);
                          setActiveTab('overview');
                          showToast(`Switched active target to ${t.name}`);
                        }}
                      >
                        <td style={{ fontWeight: 600 }}>{t.name}</td>
                        <td className="mono" style={{ color: 'var(--text-secondary)' }}>
                          {t.catalogId}
                        </td>
                        <td>{t.mission}</td>
                        <td className="mono">{t.period} d</td>
                        <td className="mono">{t.depthPpm} ppm</td>
                        <td className="mono">{t.radiusEarth} R⊕</td>
                        <td className="mono" style={{ color: 'var(--accent-primary)' }}>
                          {t.confidence}%
                        </td>
                        <td>
                          <span className={`status-pill status-pill--${t.status}`}>
                            <span className="dot" />
                            {t.statusLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          )}

          {/* View 6: Copilot */}
          {activeTab === 'copilot' && (
            <article className="panel-card">
              <div className="panel-card-head">
                <div>
                  <div className="eyebrow eyebrow-accent">
                    01 / Simulated Assistant
                  </div>
                  <h2 className="panel-title">Analysis copilot</h2>
                </div>
                <span className="micro-tag">Demo local responses</span>
              </div>

              <div className="copilot-messages">
                {chatMessages.map((msg, idx) => (
                  <div key={idx} className={`chat-bubble ${msg.role}`}>
                    {msg.text}
                  </div>
                ))}
              </div>

              <div className="copilot-prompts">
                {[
                  'Summarize vetting results',
                  'Is this in the habitable zone?',
                  'Explain the orbital period',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="prompt-chip"
                    onClick={() => handleSendChat(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <form
                className="copilot-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendChat();
                }}
              >
                <input
                  type="text"
                  placeholder={`Ask about ${activeTarget.name}...`}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <SendIcon width={14} height={14} />
                  Send
                </button>
              </form>
            </article>
          )}
        </main>
      </div>

      {toast && <div className="dash-toast">{toast}</div>}
    </div>
  );
}
