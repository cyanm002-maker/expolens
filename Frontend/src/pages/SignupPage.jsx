import { useMemo, useState } from 'react';
import { AuthLayout } from '../components/AuthLayout';
import { ArrowRightIcon, EyeIcon, EyeOffIcon } from '../components/Icons';
import './AuthPages.css';

function computePasswordStrength(password) {
  if (!password) return { score: 0, label: 'Enter 8+ characters', tone: '' };
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak password', tone: 'weak' };
  if (score <= 2) return { score: 2, label: 'Fair password', tone: 'fair' };
  if (score === 3) return { score: 3, label: 'Good password', tone: 'strong' };
  return { score: 4, label: 'Strong password', tone: 'strong' };
}

export function SignupPage({ onNavigate, onLogin }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Researcher');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const strength = useMemo(() => computePasswordStrength(password), [password]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!accepted) {
      setError('Please accept the demo workspace terms to continue.');
      return;
    }

    onLogin({
      name: name.trim(),
      email: email.trim(),
      role,
      remember: true,
    });
    onNavigate('/dashboard');
  };

  return (
    <AuthLayout
      onNavigate={onNavigate}
      sideEyebrow="ONBOARDING / NEW RESEARCHER"
      sideTitle="Build your exoplanet candidate dossier."
      sideDescription="Set up a local ExoLens profile to explore simulated transit signals, evaluate false positives, and organize candidate reviews."
      sideMeta="KEPLER · K2 · TESS CATALOGS"
      sideVisual={
        <div className="auth-highlight-list">
          <div className="auth-highlight-item">
            <span className="eyebrow eyebrow-accent">01 / PHASE FOLDING</span>
            <strong>Test trial orbital periods live</strong>
            <p>Adjust period values step-by-step and watch the transit dip respond immediately.</p>
          </div>
          <div className="auth-highlight-item">
            <span className="eyebrow eyebrow-accent">02 / VETTING CHECKS</span>
            <strong>Screen out eclipsing binaries</strong>
            <p>Inspect odd/even depths, secondary eclipses, and centroid offsets in one view.</p>
          </div>
          <div className="auth-highlight-item">
            <span className="eyebrow eyebrow-accent">03 / DOSSIER EXPORT</span>
            <strong>Save structured observation reports</strong>
            <p>Export derived parameters and model confidence as JSON for team handoff.</p>
          </div>
        </div>
      }
    >
      <span className="eyebrow eyebrow-accent">REGISTRATION / EXOLENS</span>
      <h2 className="auth-card-title">Create account</h2>
      <p className="auth-card-subtitle">
        Get started with the ExoLens frontend workspace.
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {error && <div className="auth-alert">{error}</div>}

        <div className="field">
          <label htmlFor="signup-name">Full name</label>
          <input
            id="signup-name"
            type="text"
            placeholder="Dr. Clara Vega"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </div>

        <div className="field">
          <label htmlFor="signup-email">Email address</label>
          <input
            id="signup-email"
            type="email"
            placeholder="clara.vega@observatory.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </div>

        <div className="field">
          <label htmlFor="signup-role">Role</label>
          <select
            id="signup-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="Researcher">Researcher</option>
            <option value="Student">Student</option>
            <option value="Citizen scientist">Citizen scientist</option>
            <option value="Educator">Educator</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="signup-password">Password</label>
          <div className="field-input-wrap">
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              className="has-toggle"
              placeholder="Create a password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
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
          <div className="strength-meter" aria-hidden="true">
            {[1, 2, 3, 4].map((seg) => (
              <span
                key={seg}
                className={`strength-bar ${
                  seg <= strength.score ? strength.tone : ''
                }`}
              />
            ))}
          </div>
          <span className="strength-hint">{strength.label}</span>
        </div>

        <div className="field">
          <label htmlFor="signup-confirm">Confirm password</label>
          <input
            id="signup-confirm"
            type={showPassword ? 'text' : 'password'}
            placeholder="Re-enter password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />
        </div>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
          />
          I understand this is a frontend-only demo using simulated data.
        </label>

        <button type="submit" className="btn btn-primary" style={{ height: 44 }}>
          Create account
          <ArrowRightIcon width={15} height={15} />
        </button>
      </form>

      <div className="auth-switch">
        Already have an account?{' '}
        <button
          type="button"
          className="text-link-btn"
          onClick={() => onNavigate('/login')}
        >
          Sign in
        </button>
      </div>

      <div className="auth-note">
        No backend account is created — profile details remain in localStorage.
      </div>
    </AuthLayout>
  );
}
