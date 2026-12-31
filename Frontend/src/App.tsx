import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouteState } from "./router";
import { Footer, Nav, PageShell, PortalShell, type PortalTab } from "./components/Layout";
import { authLogout, authMe, getTarget, listTargets } from "./api/client";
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
  const [targets, setTargets] = useState<any[]>(TARGETS as any[]);
  const [selectedTargetId, setSelectedTargetId] = useState<string>("kepler-10");
  const [selectedRecord, setSelectedRecord] = useState<any | null>(null);
  const [portalTab, setPortalTab] = useState<PortalTab>("dashboard");

  // Load live backend targets & restore backend auth session on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const liveList = await listTargets();
        if (!cancelled && Array.isArray(liveList) && liveList.length > 0) {
          setTargets(liveList);
        }
      } catch {
        // Keep static TARGETS fallback if backend is offline
      }

      const me = await authMe();
      if (!cancelled && me) {
        setUser(me);
        try {
          window.localStorage.setItem(SESSION_KEY, JSON.stringify(me));
        } catch {
          // ignore storage errors
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load full TargetRecord when selectedTargetId changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rec = await getTarget(selectedTargetId);
        if (!cancelled && rec) {
          setSelectedRecord(rec);
        }
      } catch {
        if (!cancelled) {
          setSelectedRecord(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedTargetId]);

  const upsertTargetInList = useCallback((record: any) => {
    setSelectedRecord(record);
    setTargets((prev) => {
      const idx = prev.findIndex((t) => t.id === record.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...record };
        return copy;
      }
      return [record, ...prev];
    });
  }, []);

  const activeTarget = useMemo(() => {
    if (selectedRecord && selectedRecord.id === selectedTargetId) return selectedRecord;
    return (
      targets.find((t) => t.id === selectedTargetId) ||
      (TARGETS as any[]).find((t) => t.id === selectedTargetId) ||
      targets[0] ||
      TARGETS[0]
    );
  }, [selectedRecord, selectedTargetId, targets]);

  const pendingReviewCount = useMemo(
    () => targets.filter((t) => t.status === "review").length,
    [targets],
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
    void authLogout();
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
        activeFlareCount={activeTarget.flares?.length ?? 0}
      >
        <Portal
          user={user}
          activeTab={portalTab}
          onSelectTab={setPortalTab}
          selectedTargetId={selectedTargetId}
          onSelectTarget={setSelectedTargetId}
          targets={targets}
          onTargetUpdated={upsertTargetInList}
        />
      </PortalShell>
    );
  }

  return (
    <PageShell>
      <Nav route={route} user={user} />
      <main key={route} className="page-enter">
        {route === "home" && <Home />}
        {route === "explorer" && <Explorer targets={targets} onSelectTarget={setSelectedTargetId} />}
        {route === "catalog" && (
          <Catalog
            initialQuery={params.get("q") ?? undefined}
            targets={targets}
            onSelectTarget={setSelectedTargetId}
          />
        )}
        {route === "analysis" && (
          <Analysis
            selectedTargetId={selectedTargetId}
            onSelectTarget={setSelectedTargetId}
            targets={targets}
            onTargetUpdated={upsertTargetInList}
          />
        )}
        {route === "auth" && <Auth params={params} onLogin={handleLogin} />}
      </main>
      {route !== "auth" && <Footer />}
    </PageShell>
  );
}
