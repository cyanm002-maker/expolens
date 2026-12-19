import { useCallback, useEffect, useState } from 'react';
import { DashboardPage } from './pages/DashboardPage';
import { IndexPage } from './pages/IndexPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';

const SESSION_KEY = 'exolens_demo_user';

function normalizePath(rawPath) {
  const cleaned = rawPath.toLowerCase().replace(/\/+$/, '') || '/';
  if (cleaned === '/index' || cleaned === '/index.html' || cleaned === '/home') {
    return '/';
  }
  if (['/login', '/signup', '/dashboard'].includes(cleaned)) {
    return cleaned;
  }
  return '/';
}

function loadSavedUser() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function App() {
  const [route, setRoute] = useState(() =>
    normalizePath(window.location.pathname)
  );
  const [user, setUser] = useState(loadSavedUser);
  const [selectedTargetId, setSelectedTargetId] = useState('kepler-10');

  useEffect(() => {
    const handlePopState = () => {
      setRoute(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((nextPath) => {
    const target = normalizePath(nextPath);
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleLogin = useCallback((profile) => {
    const sessionUser = {
      name: profile.name,
      email: profile.email,
      role: profile.role || 'Researcher',
    };
    setUser(sessionUser);
    try {
      if (profile.remember) {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
      } else {
        window.localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage errors in restricted environments
    }
  }, []);

  const handleLogout = useCallback(() => {
    setUser(null);
    try {
      window.localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  if (route === '/login') {
    return <LoginPage onNavigate={navigate} onLogin={handleLogin} />;
  }

  if (route === '/signup') {
    return <SignupPage onNavigate={navigate} onLogin={handleLogin} />;
  }

  if (route === '/dashboard') {
    return (
      <DashboardPage
        user={user}
        selectedTargetId={selectedTargetId}
        onSelectTarget={setSelectedTargetId}
        onLogout={handleLogout}
        onNavigate={navigate}
      />
    );
  }

  return (
    <IndexPage
      user={user}
      onNavigate={navigate}
      onSelectTarget={setSelectedTargetId}
    />
  );
}

export default App;
