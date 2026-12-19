import { BrandMark } from './BrandMark';
import { ArrowLeftIcon } from './Icons';

export function AuthLayout({
  onNavigate,
  sideEyebrow,
  sideTitle,
  sideDescription,
  sideVisual,
  sideMeta,
  children,
}) {
  return (
    <div className="auth-shell observatory-grid">
      <aside className="auth-aside">
        <div className="auth-aside-top">
          <button
            type="button"
            className="auth-brand-btn"
            onClick={() => onNavigate('/')}
          >
            <BrandMark size={32} />
          </button>
          <button
            type="button"
            className="btn btn-ghost auth-back-link"
            onClick={() => onNavigate('/')}
          >
            <ArrowLeftIcon width={14} height={14} />
            Back to home
          </button>
        </div>

        <div className="auth-aside-body">
          <span className="eyebrow eyebrow-accent">{sideEyebrow}</span>
          <h1 className="auth-aside-title">{sideTitle}</h1>
          <p className="auth-aside-desc">{sideDescription}</p>
          <div className="auth-visual-slot">{sideVisual}</div>
        </div>

        <div className="auth-aside-footer mono">
          <span>{sideMeta}</span>
          <span className="status-pill status-pill--simulated">
            <span className="dot" />
            DEMO MODE
          </span>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-mobile-header">
          <button
            type="button"
            className="auth-brand-btn"
            onClick={() => onNavigate('/')}
          >
            <BrandMark size={30} />
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onNavigate('/')}
          >
            Home
          </button>
        </div>
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}
