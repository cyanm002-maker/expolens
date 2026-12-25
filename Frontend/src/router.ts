import { useEffect, useState } from "react";

export type Route = "home" | "explorer" | "catalog" | "analysis" | "portal" | "auth";

export interface RouteState {
  route: Route;
  params: URLSearchParams;
}

const ROUTES: Route[] = ["home", "explorer", "catalog", "analysis", "portal", "auth"];

export function parseLocation(): RouteState {
  const hash = window.location.hash;
  if (hash && hash !== "#" && hash !== "#/") {
    return parseHash(hash);
  }
  const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (pathname === "/login") {
    return { route: "auth", params: new URLSearchParams({ mode: "signin" }) };
  }
  if (pathname === "/signup") {
    return { route: "auth", params: new URLSearchParams({ mode: "signup" }) };
  }
  if (pathname === "/dashboard") {
    return { route: "portal", params: new URLSearchParams() };
  }
  return parseHash(hash);
}

export function parseHash(hash: string): RouteState {
  const raw = hash.replace(/^#\/?/, "");
  const [path, qs] = raw.split("?");
  const clean = path.replace(/\/$/, "");
  const route = (ROUTES.find((r) => r === clean) ?? "home") as Route;
  return { route, params: new URLSearchParams(qs ?? "") };
}

export function navigate(route: Route, params?: Record<string, string>) {
  const qs = params ? new URLSearchParams(params).toString() : "";
  const next = `#/${route}${qs ? `?${qs}` : ""}`;
  if (window.location.hash === next) return;
  window.location.hash = next;
}

export function useRouteState(): RouteState {
  const [state, setState] = useState<RouteState>(() => parseLocation());
  useEffect(() => {
    const onChange = () => setState(parseHash(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return state;
}
