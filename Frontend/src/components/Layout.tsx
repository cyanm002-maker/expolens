import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../utils/cn";
import { IMAGES } from "../data/images";
import { navigate, type Route } from "../router";
import { getUserInitials, type SessionUser } from "../utils/dossier";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconBell,
  IconChart,
  IconChevronDown,
  IconDatabase,
  IconFile,
  IconFlare,
  IconGlobe,
  IconHome,
  IconMenu,
  IconNasa,
  IconOrbit,
  IconSearch,
  IconSettings,
  IconShield,
  IconStar,
  IconTelescope,
  IconWave,
  IconX,
} from "./Icons";
import { Logo, Starfield } from "./ui";

interface MenuItem {
  label: string;
  description: string;
  route: Route;
  icon: ReactNode;
}

const MENUS: Record<string, MenuItem[]> = {
  Explore: [
    { label: "Planetary Systems", description: "Interactive orbital orrery", route: "explorer", icon: <IconOrbit className="h-4 w-4" /> },
    { label: "Exoplanet Catalog", description: "6,412 validated candidates", route: "catalog", icon: <IconStar className="h-4 w-4" /> },
    { label: "Stellar Analysis", description: "Light curves & spectra", route: "analysis", icon: <IconChart className="h-4 w-4" /> },
  ],
  "Research Tools": [
    { label: "Flare Detection", description: "ML-based event classification", route: "analysis", icon: <IconFlare className="h-4 w-4" /> },
    { label: "Transit Photometry", description: "Phased light-curve fitting", route: "analysis", icon: <IconWave className="h-4 w-4" /> },
    { label: "Habitability Screening", description: "HZ boundary modelling", route: "explorer", icon: <IconGlobe className="h-4 w-4" /> },
    { label: "Research Portal", description: "Your observing workspace", route: "portal", icon: <IconDatabase className="h-4 w-4" /> },
  ],
  Data: [
    { label: "Mission Archive", description: "Kepler · TESS · Gaia", route: "catalog", icon: <IconNasa className="h-4 w-4" /> },
    { label: "Data Explorer", description: "Query observation tables", route: "portal", icon: <IconDatabase className="h-4 w-4" /> },
    { label: "Research Reports", description: "Published analyses", route: "portal", icon: <IconFile className="h-4 w-4" /> },
  ],
};

export function Nav({
  route,
  user,
}: {
  route: Route;
  user?: SessionUser | null;
}) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    setMobile(false);
    setOpenMenu(null);
  }, [route]);

  const go = (r: Route, params?: Record<string, string>) => navigate(r, params);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 border-b transition-all duration-500",
        scrolled
          ? "border-line/80 bg-abyss/85 backdrop-blur-xl"
          : "border-transparent bg-gradient-to-b from-void/80 to-transparent",
      )}
    >
      <div ref={navRef} className="mx-auto flex h-[70px] w-full max-w-[1440px] items-center gap-3 px-4 sm:gap-6 sm:px-8">
        <button onClick={() => go("home")} aria-label="ExoLens home" className="shrink-0">
          <Logo />
        </button>

        <nav className="ml-6 hidden items-center gap-1 lg:flex">
          {Object.keys(MENUS).map((key) => (
            <div key={key} className="relative" onMouseEnter={() => setOpenMenu(key)} onMouseLeave={() => setOpenMenu(null)}>
              <button
                onClick={() => setOpenMenu(openMenu === key ? null : key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-2 text-[12.5px] transition-colors",
                  openMenu === key ? "text-ink" : "text-muted hover:text-ink",
                )}
                aria-expanded={openMenu === key}
              >
                {key}
                <IconChevronDown className={cn("h-3 w-3 transition-transform duration-300", openMenu === key && "rotate-180")} />
              </button>
              <div
                className={cn(
                  "absolute left-0 top-full w-[302px] origin-top-left pt-3 transition-all duration-300",
                  openMenu === key ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0",
                )}
              >
                <div className="panel overflow-hidden p-1.5 shadow-[0_30px_70px_-30px_rgba(0,0,0,0.95)]">
                  {MENUS[key].map((item) => (
                    <button
                      key={item.label}
                      onClick={() => go(item.route)}
                      className="group flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-panel-2/60 text-mint/80 transition group-hover:border-mint/30 group-hover:text-mint">
                        {item.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] text-ink">{item.label}</span>
                        <span className="mt-0.5 block text-[10.5px] text-dim">{item.description}</span>
                      </span>
                      <IconArrowUpRight className="ml-auto mt-1 h-3 w-3 text-dim opacity-0 transition group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
          <button onClick={() => go("home")} className="rounded-md px-3 py-2 text-[12.5px] text-muted transition-colors hover:text-ink">
            About
          </button>
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          <div className="mr-2 hidden items-center gap-2 rounded-full border border-line/80 bg-panel/60 px-3 py-1.5 xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
            <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-dim">TESS · Sector 91</span>
          </div>
          {user ? (
            <button onClick={() => go("portal")} className="btn btn-primary hidden !px-4 !py-2 text-[12px] sm:inline-flex">
              Open Portal
              <IconArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <>
              <button onClick={() => go("auth")} className="btn btn-quiet hidden !px-4 !py-2 text-[12px] sm:inline-flex">
                Log in
              </button>
              <button onClick={() => go("auth", { mode: "signup" })} className="btn btn-primary hidden !px-4 !py-2 text-[12px] sm:inline-flex">
                Sign up
              </button>
            </>
          )}
          <button
            onClick={() => setMobile((m) => !m)}
            aria-label="Toggle navigation"
            className="grid h-9 w-9 place-items-center rounded-md border border-line text-muted lg:hidden"
          >
            {mobile ? <IconX className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div
        className={cn(
          "overflow-hidden border-t border-line/60 bg-abyss/95 backdrop-blur-xl transition-[max-height,opacity] duration-500 lg:hidden",
          mobile ? "max-h-[560px] opacity-100" : "max-h-0 opacity-0",
        )}
      >
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">
          {Object.entries(MENUS).map(([key, items]) => (
            <div key={key} className="mb-4">
              <div className="mono-label mb-2">{key}</div>
              <div className="grid gap-1">
                {items.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => go(item.route)}
                    className="flex items-center gap-3 rounded-md px-2 py-2 text-left text-[13px] text-muted transition hover:bg-white/[0.04] hover:text-ink"
                  >
                    <span className="text-mint/70">{item.icon}</span>
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-4 flex gap-2.5 border-t border-line/60 pt-4">
            {user ? (
              <button onClick={() => go("portal")} className="btn btn-primary flex-1">
                Open Portal
              </button>
            ) : (
              <>
                <button onClick={() => go("auth")} className="btn btn-quiet flex-1">
                  Log in
                </button>
                <button onClick={() => go("auth", { mode: "signup" })} className="btn btn-primary flex-1">
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

const FOOTER_LINKS: { title: string; items: { label: string; route: Route }[] }[] = [
  {
    title: "Platform",
    items: [
      { label: "Planetary Systems", route: "explorer" },
      { label: "Exoplanet Catalog", route: "catalog" },
      { label: "Stellar Analysis", route: "analysis" },
      { label: "Research Portal", route: "portal" },
    ],
  },
  {
    title: "Research",
    items: [
      { label: "Transit Photometry", route: "analysis" },
      { label: "Flare Classification", route: "analysis" },
      { label: "Habitability Screening", route: "explorer" },
      { label: "Model Card", route: "analysis" },
    ],
  },
  {
    title: "Data",
    items: [
      { label: "NASA Exoplanet Archive", route: "catalog" },
      { label: "TESS Mission", route: "catalog" },
      { label: "Kepler / K2", route: "catalog" },
      { label: "Gaia DR3", route: "catalog" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="relative mt-24 border-t border-line/70 bg-void/60">
      <div className="mx-auto max-w-[1440px] px-5 py-14 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.5fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-5 max-w-xs text-[12.5px] leading-relaxed text-dim">
              An advanced astronomical research platform for detecting, analysing and classifying
              exoplanet candidates and stellar flares.
            </p>
            <div className="mt-6 flex w-fit items-center gap-2 rounded-md border border-line/80 bg-panel/40 px-3 py-2">
              <IconNasa className="h-4 w-4 text-ice" />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">
                Mission data · Kepler / TESS / Gaia
              </span>
            </div>
          </div>
          {FOOTER_LINKS.map((col) => (
            <div key={col.title}>
              <div className="mono-label mb-4">{col.title}</div>
              <ul className="space-y-2.5">
                {col.items.map((item) => (
                  <li key={item.label}>
                    <button
                      onClick={() => navigate(item.route)}
                      className="link-underline text-[12.5px] text-muted"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-4 border-t border-line/60 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim">
            © 2026 ExoLens Research Group · Demonstration dataset
          </p>
          <div className="flex items-center gap-5">
            {["Methodology", "Privacy", "Status"].map((l) => (
              <button key={l} className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim transition hover:text-mint">
                {l}
              </button>
            ))}
            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-mint/80">
              <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" /> All systems nominal
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-clip bg-abyss">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 90% 55% at 18% -8%, rgba(24,62,76,0.5), transparent 62%), radial-gradient(ellipse 70% 45% at 92% 4%, rgba(74,48,22,0.22), transparent 58%), linear-gradient(180deg,#060e17 0%,#04080e 100%)",
          }}
        />
        <img
          src={IMAGES.nebula}
          alt=""
          className="absolute inset-x-0 top-0 h-[1100px] w-full object-cover opacity-[0.14] mask-fade-b"
        />
        <div className="absolute inset-0 grid-bg opacity-40 mask-fade-b" />
        <Starfield count={130} />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export type PortalTab =
  | "dashboard"
  | "analysis"
  | "flares"
  | "vetting"
  | "copilot";

const SIDEBAR: {
  id: string;
  label: string;
  tab?: PortalTab;
  route?: Route;
  icon: ReactNode;
}[] = [
  { id: "dashboard", label: "Dashboard", tab: "dashboard", icon: <IconHome className="h-4 w-4" /> },
  { id: "search", label: "Exoplanet Search", route: "catalog", icon: <IconSearch className="h-4 w-4" /> },
  { id: "analysis", label: "Stellar Analysis", tab: "analysis", icon: <IconStar className="h-4 w-4" /> },
  { id: "flares", label: "Flare Detection", tab: "flares", icon: <IconFlare className="h-4 w-4" /> },
  { id: "explorer", label: "Planetary Systems", route: "explorer", icon: <IconOrbit className="h-4 w-4" /> },
  { id: "vetting", label: "Vetting & Stellar", tab: "vetting", icon: <IconShield className="h-4 w-4" /> },
  { id: "copilot", label: "Research Copilot", tab: "copilot", icon: <IconFile className="h-4 w-4" /> },
  { id: "settings", label: "Settings", route: "auth", icon: <IconSettings className="h-4 w-4" /> },
];

export function PortalShell({
  children,
  activeTab = "dashboard",
  onSelectTab,
  user,
  onLogout,
  activeTargetName,
  activeTargetCatalogId,
  activeTargetQuarter,
  pendingReviewCount = 0,
  activeFlareCount = 0,
}: {
  route?: Route;
  children: ReactNode;
  activeTab?: PortalTab;
  onSelectTab?: (tab: PortalTab) => void;
  user?: SessionUser | null;
  onLogout?: () => void;
  activeTargetName?: string;
  activeTargetCatalogId?: string;
  activeTargetQuarter?: string;
  pendingReviewCount?: number;
  activeFlareCount?: number;
}) {
  const [query, setQuery] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const initials = getUserInitials(user ?? null);
  const displayName = user?.name || "Dr. Mara Gellert";
  const displayRole = user?.role || "Demo Session";

  const submit = () => {
    if (query.trim()) navigate("catalog", { q: query.trim() });
  };

  const handleNavItem = (item: (typeof SIDEBAR)[number]) => {
    setMobileOpen(false);
    if (item.tab && onSelectTab) {
      onSelectTab(item.tab);
    } else if (item.route) {
      navigate(item.route);
    }
  };

  return (
    <div className="relative min-h-screen w-full max-w-full overflow-x-clip bg-abyss">
      <div className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 50% at 12% 0%, rgba(24,62,76,0.45), transparent 60%), radial-gradient(ellipse 60% 40% at 95% 10%, rgba(74,48,22,0.16), transparent 60%)",
          }}
        />
        <Starfield count={80} />
      </div>

      {/* mobile sidebar backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-void/70 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div className="relative mx-auto flex max-w-[1560px]">
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex h-screen w-[252px] shrink-0 flex-col border-r border-line/60 bg-abyss/95 px-4 py-5 backdrop-blur-xl transition-transform duration-300 lg:sticky lg:top-0 lg:z-20 lg:translate-x-0 lg:bg-transparent lg:backdrop-blur-none",
            mobileOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="mb-7 flex items-center justify-between px-2">
            <button onClick={() => navigate("home")} className="text-left">
              <Logo />
            </button>
            <button
              onClick={() => setMobileOpen(false)}
              className="grid h-8 w-8 place-items-center rounded-md border border-line text-muted lg:hidden"
              aria-label="Close sidebar"
            >
              <IconX className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex flex-col gap-1">
            {SIDEBAR.map((item) => {
              const isActive = item.tab === activeTab;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavItem(item)}
                  className={cn(
                    "group flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-[12.5px] transition-all",
                    isActive
                      ? "bg-mint/[0.09] text-mint shadow-[inset_0_0_0_1px_rgba(116,227,207,0.16)]"
                      : "text-muted hover:bg-white/[0.035] hover:text-ink",
                  )}
                >
                  <span className={cn("transition-colors", isActive ? "text-mint" : "text-dim group-hover:text-muted")}>
                    {item.icon}
                  </span>
                  {item.label}
                  {isActive && <span className="ml-auto h-1 w-1 rounded-full bg-mint" />}
                </button>
              );
            })}
          </nav>
          <div className="mt-auto">
            <div className="panel-inset p-3.5">
              <div className="flex items-center gap-2">
                <IconNasa className="h-5 w-5 text-ice" />
                <div className="min-w-0">
                  <div className="truncate text-[11.5px] text-ink">
                    {activeTargetName || "NASA Missions"}
                  </div>
                  <div className="truncate font-mono text-[8.5px] uppercase tracking-[0.12em] text-dim">
                    {activeTargetCatalogId
                      ? `${activeTargetCatalogId} · ${activeTargetQuarter || ""}`
                      : "Kepler · TESS · Gaia"}
                  </div>
                </div>
              </div>
              <div className="mt-3 h-px w-full bg-line/70" />
              <div className="mt-2.5 flex items-center justify-between font-mono text-[9px] text-dim">
                <span>DEMO ARCHIVE</span>
                <span className="text-mint">98.2%</span>
              </div>
            </div>
            <button
              onClick={() => (user ? setUserMenuOpen((v) => !v) : navigate("auth"))}
              className="mt-3 flex w-full items-center gap-3 rounded-md px-3 py-2 text-[12px] text-muted transition hover:bg-white/[0.035] hover:text-ink"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber/80 to-ember/70 font-mono text-[10px] text-void">
                {initials}
              </span>
              <span className="min-w-0 flex-1 truncate text-left">
                <span className="block truncate">{displayName}</span>
                <span className="block truncate font-mono text-[8px] uppercase tracking-[0.1em] text-dim">
                  {displayRole}
                </span>
              </span>
              <IconChevronDown className="ml-auto h-3 w-3 text-dim" />
            </button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="sticky top-0 z-30 flex h-[64px] items-center gap-4 border-b border-line/60 bg-abyss/80 px-4 backdrop-blur-xl sm:px-6">
            <button
              onClick={() => setMobileOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-md border border-line text-muted lg:hidden"
              aria-label="Open sidebar"
            >
              <IconMenu className="h-4 w-4" />
            </button>
            <button onClick={() => navigate("home")} className="lg:hidden">
              <Logo compact />
            </button>
            <div className="relative hidden max-w-[420px] flex-1 sm:block">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                placeholder="Search stars, exoplanets, or coordinates…"
                className="field !py-2 pl-9 pr-3 text-[12px]"
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <div className="relative">
                <button
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setUserMenuOpen(false);
                  }}
                  className="relative grid h-9 w-9 place-items-center rounded-md border border-line text-muted transition hover:border-mint/30 hover:text-mint"
                  aria-label="Notifications"
                >
                  <IconBell className="h-4 w-4" />
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-amber" />
                </button>
                {notifOpen && (
                  <div className="panel absolute right-0 top-11 z-40 w-[290px] p-4 shadow-2xl">
                    <div className="mono-label mb-3">Workspace Alerts</div>
                    <div className="space-y-2.5 text-[11.5px]">
                      <div className="rounded-md border border-line/70 bg-void/50 p-2.5">
                        <div className="text-ink">{pendingReviewCount} candidates awaiting review</div>
                        <div className="mt-1 text-[10.5px] text-dim">Inspect pixel centroid and Gaia DR3 RUWE flags.</div>
                      </div>
                      <div className="rounded-md border border-line/70 bg-void/50 p-2.5">
                        <div className="text-ink">{activeFlareCount} flare event(s) on {activeTargetName}</div>
                        <div className="mt-1 text-[10.5px] text-dim">View detrended vs raw flux in Flare Detection.</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  onClick={() => {
                    setUserMenuOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-md border border-line py-1 pl-1 pr-2.5 transition hover:border-mint/30"
                >
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-amber/80 to-ember/70 font-mono text-[10px] text-void">
                    {initials}
                  </span>
                  <IconChevronDown className="h-3 w-3 text-dim" />
                </button>
                {userMenuOpen && (
                  <div className="panel absolute right-0 top-11 z-40 w-[210px] p-2 shadow-2xl">
                    <div className="border-b border-line/60 px-2.5 pb-2 pt-1">
                      <div className="truncate text-[12px] text-ink">{displayName}</div>
                      <div className="truncate font-mono text-[9px] text-dim">{user?.email || "demo@exolens.local"}</div>
                    </div>
                    <div className="mt-1 flex flex-col gap-0.5">
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate("home");
                        }}
                        className="rounded-md px-2.5 py-2 text-left text-[11.5px] text-muted transition hover:bg-white/[0.04] hover:text-ink"
                      >
                        Public Home
                      </button>
                      {user ? (
                        <button
                          onClick={() => {
                            setUserMenuOpen(false);
                            onLogout?.();
                            navigate("auth");
                          }}
                          className="rounded-md px-2.5 py-2 text-left text-[11.5px] text-ember transition hover:bg-ember/10"
                        >
                          Sign out
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigate("auth");
                          }}
                          className="rounded-md px-2.5 py-2 text-left text-[11.5px] text-mint transition hover:bg-mint/10"
                        >
                          Sign in
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          <main className="px-4 py-6 sm:px-6 lg:px-7">{children}</main>
        </div>
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: string[] }) {
  return (
    <div className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
      <button onClick={() => navigate("home")} className="transition hover:text-mint">
        ExoLens
      </button>
      {items.map((it) => (
        <span key={it} className="flex items-center gap-2">
          <span className="text-line">/</span>
          <span className="text-muted">{it}</span>
        </span>
      ))}
      <IconArrowRight className="ml-1 h-3 w-3 text-line" />
    </div>
  );
}

export const NAV_ICONS = { IconTelescope, IconChart, IconGlobe };
