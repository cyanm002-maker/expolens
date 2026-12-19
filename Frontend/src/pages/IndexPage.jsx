import { useMemo } from 'react';
import { BrandMark } from '../components/BrandMark';
import {
  ArrowRightIcon,
  SignalIcon,
  StellarIcon,
  VettingIcon,
} from '../components/Icons';
import { LightCurveChart } from '../components/LightCurveChart';
import { TARGETS, generateLightCurve } from '../data/targets';
import './IndexPage.css';

export function IndexPage({ user, onNavigate, onSelectTarget }) {
  const heroTarget = TARGETS[0];
  const heroCurve = useMemo(() => generateLightCurve(heroTarget), [heroTarget]);

  const handleOpenTarget = (target) => {
    onSelectTarget(target.id);
    onNavigate('/dashboard');
  };

  return (
    <div className="index-page">
      <header className="index-nav">
        <div className="index-nav-inner">
          <button
            type="button"
            className="index-brand-btn"
            onClick={() => onNavigate('/')}
          >
            <BrandMark size={30} />
          </button>

          <nav className="index-nav-links" aria-label="Primary">
            <a href="#capabilities">Capabilities</a>
            <a href="#workflow">Workflow</a>
            <a href="#catalog">Targets</a>
          </nav>

          <div className="index-nav-actions">
            {user ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate('/dashboard')}
              >
                Open dashboard
                <ArrowRightIcon width={14} height={14} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => onNavigate('/login')}
                >
                  Log in
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-hide-mobile"
                  onClick={() => onNavigate('/signup')}
                >
                  Sign up
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigate('/dashboard')}
                >
                  Dashboard
                  <ArrowRightIcon width={14} height={14} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="index-container hero">
          <div>
            <div className="hero-eyebrow">
              <span className="status-pill status-pill--simulated">
                <span className="dot" />
                SIMULATED DATA · KEPLER &amp; TESS
              </span>
            </div>
            <h1 className="hero-title">
              Precision transit detection for{' '}
              <span>exoplanet discovery.</span>
            </h1>
            <p className="hero-subtitle">
              ExoLens gives researchers and students a calm, high-contrast
              observatory workspace to inspect phase-folded light curves, test
              trial orbital periods, and vet transit candidates.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate('/dashboard')}
              >
                Launch workspace
                <ArrowRightIcon width={15} height={15} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('/signup')}
              >
                Create free account
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onNavigate('/login')}
              >
                Sign in
              </button>
            </div>
            <div className="hero-meta mono">
              <span>OBSERVATION / KIC · TIC · EPIC</span>
              <span>CLIENT-SIDE DEMO MODE</span>
            </div>
          </div>

          <div className="hero-preview">
            <div className="hero-preview-top">
              <div>
                <div className="eyebrow eyebrow-accent">
                  01 / TRANSIT SIGNAL · {heroTarget.catalogId}
                </div>
                <h2 className="hero-preview-title">
                  {heroTarget.name} · Phase-folded curve
                </h2>
              </div>
              <span className="status-pill status-pill--review">
                <span className="dot" />
                {heroTarget.statusLabel}
              </span>
            </div>

            <LightCurveChart
              cadences={heroCurve.cadences}
              bins={heroCurve.bins}
              height={225}
              compact
            />

            <div className="hero-preview-stats">
              <div>
                <div className="hero-preview-stat-label">Classification</div>
                <div className="hero-preview-stat-value accent">
                  {heroTarget.confidence}% Candidate
                </div>
              </div>
              <div>
                <div className="hero-preview-stat-label">Orbital Period</div>
                <div className="hero-preview-stat-value">
                  {heroTarget.period} d
                </div>
              </div>
              <div>
                <div className="hero-preview-stat-label">Transit Depth</div>
                <div className="hero-preview-stat-value">
                  {heroTarget.depthPpm} ppm
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="metrics-ribbon" aria-label="Workspace metrics">
          <div className="index-container metrics-grid">
            <div className="metric-item">
              <div className="metric-value">5,400+</div>
              <div className="metric-label">Reference light curves indexed</div>
            </div>
            <div className="metric-item">
              <div className="metric-value">3</div>
              <div className="metric-label">Missions: Kepler, K2, TESS</div>
            </div>
            <div className="metric-item">
              <div className="metric-value">6</div>
              <div className="metric-label">Automated vetting checks</div>
            </div>
            <div className="metric-item">
              <div className="metric-value">97%</div>
              <div className="metric-label">Demo model precision benchmark</div>
            </div>
          </div>
        </section>

        <section id="capabilities" className="index-container index-section">
          <div className="section-header">
            <span className="eyebrow eyebrow-accent">
              01 / WORKSPACE CAPABILITIES
            </span>
            <h2 className="section-title">
              Built for clear signal diagnostics.
            </h2>
            <p className="section-desc">
              Every panel mirrors the workflow of real transit vetting teams
              without cluttering the light curve.
            </p>
          </div>

          <div className="feature-grid">
            <article className="feature-card">
              <span className="feature-icon-box">
                <SignalIcon />
              </span>
              <span className="eyebrow">01 / FOLD &amp; TUNE</span>
              <h3>Interactive phase folding</h3>
              <p>
                Step the trial orbital period up or down to watch the transit
                dip sharpen or smear out in real time across binned cadences.
              </p>
            </article>

            <article className="feature-card">
              <span className="feature-icon-box">
                <VettingIcon />
              </span>
              <span className="eyebrow">02 / FALSE POSITIVES</span>
              <h3>Astrophysical vetting checks</h3>
              <p>
                Compare odd and even transit depths, secondary eclipses, pixel
                centroid shifts, and U- vs V-shaped morphology side by side.
              </p>
            </article>

            <article className="feature-card">
              <span className="feature-icon-box">
                <StellarIcon />
              </span>
              <span className="eyebrow">03 / CONTEXT &amp; EXPORT</span>
              <h3>Stellar parameters &amp; dossiers</h3>
              <p>
                Inspect host star temperature, radius, and habitable zone
                bounds, then export a structured JSON dossier for review.
              </p>
            </article>
          </div>
        </section>

        <section
          id="workflow"
          className="index-container index-section"
          style={{ paddingTop: 0 }}
        >
          <div className="section-header">
            <span className="eyebrow eyebrow-accent">02 / OBSERVATION FLOW</span>
            <h2 className="section-title">From target query to candidate dossier.</h2>
          </div>

          <div className="feature-grid">
            <article className="feature-card">
              <span className="eyebrow eyebrow-accent">STEP 01</span>
              <h3>Select target &amp; mission</h3>
              <p>
                Search by star name, KIC, TIC, or EPIC identifier and choose the
                observing quarter, sector, or campaign.
              </p>
            </article>
            <article className="feature-card">
              <span className="eyebrow eyebrow-accent">STEP 02</span>
              <h3>Inspect curve &amp; vetting</h3>
              <p>
                Verify the folded transit centered at φ = 0, check periodogram
                power peaks, and review calibrated classification scores.
              </p>
            </article>
            <article className="feature-card">
              <span className="eyebrow eyebrow-accent">STEP 03</span>
              <h3>Export analysis dossier</h3>
              <p>
                Download the complete parameter sheet and vetting report
                directly from the dashboard workspace.
              </p>
            </article>
          </div>
        </section>

        <section
          id="catalog"
          className="index-container index-section"
          style={{ paddingTop: 0 }}
        >
          <div className="section-header">
            <span className="eyebrow eyebrow-accent">03 / DEMO TARGETS</span>
            <h2 className="section-title">Jump straight into an observation.</h2>
            <p className="section-desc">
              Select any simulated target below to open it inside the ExoLens
              dashboard.
            </p>
          </div>

          <div className="target-strip-grid">
            {TARGETS.slice(0, 4).map((target) => (
              <button
                key={target.id}
                type="button"
                className="target-strip-card"
                onClick={() => handleOpenTarget(target)}
              >
                <span
                  className={`status-pill status-pill--${target.status}`}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <span className="dot" />
                  {target.statusLabel}
                </span>
                <span className="target-strip-name">{target.name}</span>
                <span className="target-strip-id">
                  {target.catalogId} · {target.quarterShort}
                </span>
                <div className="target-strip-footer">
                  <span>{target.period} d</span>
                  <strong>{target.confidence}%</strong>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="index-container">
          <div className="cta-band">
            <div>
              <span className="eyebrow eyebrow-accent">
                READY TO OBSERVE
              </span>
              <h2>Start inspecting transit candidates in seconds.</h2>
              <p>
                Create a local demo account or launch the workspace directly to
                explore Kepler, K2, and TESS simulated observations.
              </p>
            </div>
            <div className="cta-band-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate('/signup')}
              >
                Create account
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('/dashboard')}
              >
                Open dashboard
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="index-footer">
        <div className="index-container index-footer-inner">
          <BrandMark size={24} />
          <div className="index-footer-links">
            <button type="button" onClick={() => onNavigate('/')}>
              Home
            </button>
            <button type="button" onClick={() => onNavigate('/login')}>
              Log in
            </button>
            <button type="button" onClick={() => onNavigate('/signup')}>
              Sign up
            </button>
            <button type="button" onClick={() => onNavigate('/dashboard')}>
              Dashboard
            </button>
          </div>
          <span className="mono" style={{ fontSize: '0.72rem' }}>
            EXOLENS FRONTEND · SIMULATED DATA
          </span>
        </div>
      </footer>
    </div>
  );
}
