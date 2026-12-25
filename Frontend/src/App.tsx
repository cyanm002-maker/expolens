import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouteState } from "./router";
import { Footer, Nav, PageShell, PortalShell, type PortalTab } from "./components/Layout";
import { TARGETS } from "./data/targets";
import type { SessionUser } from "./utils/dossier";
import Home from "./pages/Home";
import Explorer from "./pages/Explorer";
import Catalog from "./pages/Catalog";
import Analysis from "./pages/Analysis";
import Portal from "./pages/Portal";
import Auth from "./pages/Auth";

const SESSION_KEY = "exolens_demo_user";

function loadSavedUser(): SessionUser | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const { route, params } = useRouteState();
  const [user, setUser] = useState<SessionUser | null>(loadSavedUser);
  const [selectedTargetId, setSelectedTargetId] = useState<string>("kepler-10");
  const [portalTab, setPortalTab] = useState<PortalTab>("dashboard");

  const activeTarget = useMemo(
    () => (TARGETS as any[]).find((t) => t.id === selectedTargetId) || TARGETS[0],
    [selectedTargetId],
  );
  const pendingReviewCount = useMemo(
    () => (TARGETS as any[]).filter((t) => t.status === "review").length,
    [],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [route]);

  const handleLogin = useCallback((profile: SessionUser & { remember?: boolean }) => {
    const sessionUser: SessionUser = {
      name: profile.name,
      email: profile.email,
      role: profile.role || "Researcher",
    };
    setUser(sessionUser);
    try {
      if (profile.remember !== false) {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
      } else {
        window.localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage errors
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

  if (route === "portal") {
    return (
      <PortalShell
        route={route}
        activeTab={portalTab}
        onSelectTab={setPortalTab}
        user={user}
        onLogout={handleLogout}
        activeTargetName={activeTarget.name}
        activeTargetCatalogId={activeTarget.catalogId}
        activeTargetQuarter={activeTarget.quarterShort}
        pendingReviewCount={pendingReviewCount}
        activeFlareCount={activeTarget.flares.length}
      >
        <Portal
          user={user}
          activeTab={portalTab}
          onSelectTab={setPortalTab}
          selectedTargetId={selectedTargetId}
          onSelectTarget={setSelectedTargetId}
        />
      </PortalShell>
    );
  }

  return (
    <PageShell>
      <Nav route={route} user={user} />
      <main key={route} className="page-enter">
        {route === "home" && <Home />}
        {route === "explorer" && <Explorer onSelectTarget={setSelectedTargetId} />}
        {route === "catalog" && (
          <Catalog
            initialQuery={params.get("q") ?? undefined}
            onSelectTarget={setSelectedTargetId}
          />
        )}
        {route === "analysis" && (
          <Analysis
            selectedTargetId={selectedTargetId}
            onSelectTarget={setSelectedTargetId}
          />
        )}
        {route === "auth" && <Auth params={params} onLogin={handleLogin} />}
      </main>
      {route !== "auth" && <Footer />}
    </PageShell>
  );
}
