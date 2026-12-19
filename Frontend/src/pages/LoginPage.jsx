import { useMemo, useState } from 'react';
import { AuthLayout } from '../components/AuthLayout';
import { ArrowRightIcon, EyeIcon, EyeOffIcon } from '../components/Icons';
import { LightCurveChart } from '../components/LightCurveChart';
import { TARGETS, generateLightCurve } from '../data/targets';
import './AuthPages.css';

export function LoginPage({ onNavigate, onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const target = TARGETS[0];
  const curve = useMemo(() => generateLightCurve(target), [target]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    const namePart = trimmedEmail.split('@')[0].replace(/[._-]+/g, ' ');
    const displayName = namePart
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    onLogin({
      name: displayName || 'Researcher',
      email: trimmedEmail,
      role: 'Researcher',
      remember,
    });
    onNavigate('/dashboard');
  };

  const handleDemoLogin = () => {
    onLogin({
      name: 'Dr. Clara Vega',
      email: 'clara.vega@exolens.demo',
      role: 'Exoplanet Researcher',
      remember: true,
    });
    onNavigate('/dashboard');
  };

  return (
    <AuthLayout
      onNavigate={onNavigate}
      sideEyebrow="RESEARCH WORKSPACE / SIGN IN"
      sideTitle="Resume your transit observations."
      sideDescription="Pick up where you left off with phase-folded Kepler, K2, and TESS light curves, calibrated vetting checks, and saved dossiers."
      sideMeta={target.coords}
      sideVisual={
        <div className="auth-preview-card">
          <div className="auth-preview-head">
            <div>
              <div className="eyebrow eyebrow-accent">
                {target.catalogId} · {target.quarterShort}
              </div>
              <div style={{ fontWeight: 600, fontSize: '1.05rem', marginTop: 2 }}>
                {target.name}
              </div>
            </div>
            <span className="mono" style={{ color: 'var(--accent-primary)', fontSize: '0.9rem' }}>
              {target.confidence}% candidate
            </span>
          </div>
          <LightCurveChart
            cadences={curve.cadences}
            bins={curve.bins}
            height={170}
            compact
          />
        </div>
      }
    >
      <span className="eyebrow eyebrow-accent">ACCESS / EXOLENS</span>
      <h2 className="auth-card-title">Sign in</h2>
      <p className="auth-card-subtitle">
        Enter your credentials to open your research workspace.
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {error && <div className="auth-alert">{error}</div>}
        {info && <div className="auth-alert auth-alert--info">{info}</div>}

        <div className="field">
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            type="email"
            placeholder="researcher@observatory.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>

        <div className="field">
          <label htmlFor="login-password">Password</label>
          <div className="field-input-wrap">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              className="has-toggle"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <button
              type="button"
              className="field-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </div>

        <div className="auth-row">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Keep session active
          </label>
          <button
            type="button"
            className="text-link-btn"
            onClick={() => {
              setError('');
              setInfo(
                'Frontend demo mode: no backend email service is connected. Use any valid email and 6+ character password, or click Continue with demo account.'
              );
            }}
          >
            Forgot password?
          </button>
        </div>

        <button type="submit" className="btn btn-primary" style={{ height: 44 }}>
          Sign in to workspace
          <ArrowRightIcon width={15} height={15} />
        </button>

        <div className="auth-divider">or</div>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ height: 42 }}
          onClick={handleDemoLogin}
        >
          Continue with demo account
        </button>
      </form>

      <div className="auth-switch">
        New to ExoLens?{' '}
        <button
          type="button"
          className="text-link-btn"
          onClick={() => onNavigate('/signup')}
        >
          Create an account
        </button>
      </div>

      <div className="auth-note">
        Frontend-only preview — session data is stored locally in your browser.
      </div>
    </AuthLayout>
  );
}
