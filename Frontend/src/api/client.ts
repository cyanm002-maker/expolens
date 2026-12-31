import type { PipelineStatus } from "../components/PipelineTelemetry";
import { exportTargetDossier, type SessionUser } from "../utils/dossier";

const TOKEN_KEY = "exolens_auth_token";

export interface BackendHealth {
  status: string;
  store: string;
  queue: string;
  mlModelLoaded: boolean;
  weasyprintPdfAvailable: boolean;
  demoTargetsCount: number;
}

export interface PipelineStreamEvent {
  jobId: string;
  stage: PipelineStatus | "queued";
  progress: number;
  message: string;
  targetId?: string | null;
  error?: string | null;
}

function getAuthToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = String(errBody.error);
      else if (errBody?.detail) message = String(errBody.detail);
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function getHealth(): Promise<BackendHealth> {
  return apiFetch<BackendHealth>("/api/health");
}

export function listTargets(params?: { q?: string; status?: string; mission?: string }): Promise<any[]> {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.status) sp.set("status", params.status);
  if (params?.mission) sp.set("mission", params.mission);
  const qs = sp.toString();
  return apiFetch<any[]>(`/api/targets${qs ? `?${qs}` : ""}`);
}

export function getTarget(targetId: string): Promise<any> {
  return apiFetch<any>(`/api/targets/${encodeURIComponent(targetId)}`);
}

export function getLightCurve(
  targetId: string,
  period?: number,
  mission?: string,
  quarter?: string,
): Promise<{ cadences: any[]; bins: any[]; smearFactor?: number }> {
  const sp = new URLSearchParams();
  if (period && Number.isFinite(period)) sp.set("period", String(period));
  if (mission) sp.set("mission", mission);
  if (quarter) sp.set("quarter", quarter);
  const qs = sp.toString();
  return apiFetch(`/api/targets/${encodeURIComponent(targetId)}/light-curve${qs ? `?${qs}` : ""}`);
}

export function getPeriodogram(targetId: string, mission?: string, quarter?: string): Promise<any[]> {
  const sp = new URLSearchParams();
  if (mission) sp.set("mission", mission);
  if (quarter) sp.set("quarter", quarter);
  const qs = sp.toString();
  return apiFetch(`/api/targets/${encodeURIComponent(targetId)}/periodogram${qs ? `?${qs}` : ""}`);
}

export function getOddEven(targetId: string, mission?: string, quarter?: string): Promise<any[]> {
  const sp = new URLSearchParams();
  if (mission) sp.set("mission", mission);
  if (quarter) sp.set("quarter", quarter);
  const qs = sp.toString();
  return apiFetch(`/api/targets/${encodeURIComponent(targetId)}/odd-even${qs ? `?${qs}` : ""}`);
}

export function getContinuousCurve(targetId: string, mission?: string, quarter?: string): Promise<any[]> {
  const sp = new URLSearchParams();
  if (mission) sp.set("mission", mission);
  if (quarter) sp.set("quarter", quarter);
  const qs = sp.toString();
  return apiFetch(`/api/targets/${encodeURIComponent(targetId)}/continuous${qs ? `?${qs}` : ""}`);
}

export async function runAnalysisStream(
  payload: { query: string; mission?: string; quarter?: string },
  onEvent?: (ev: PipelineStreamEvent) => void,
): Promise<any> {
  const submitted = await apiFetch<{
    jobId: string;
    status: string;
    targetId?: string | null;
    streamUrl: string;
    target?: any;
  }>("/api/analysis/run", {
    method: "POST",
    body: JSON.stringify({ ...payload, sync: false }),
  });

  if (submitted.target) {
    return submitted.target;
  }

  const jobId = submitted.jobId;
  const terminal = await new Promise<PipelineStreamEvent>((resolve, reject) => {
    let settled = false;
    const es = new EventSource(submitted.streamUrl || `/api/analysis/jobs/${jobId}/stream`);

    const finish = (ev: PipelineStreamEvent) => {
      if (settled) return;
      settled = true;
      es.close();
      resolve(ev);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      es.close();
      reject(err);
    };

    const handleStage = (raw: MessageEvent) => {
      try {
        const parsed = JSON.parse(raw.data) as PipelineStreamEvent;
        onEvent?.(parsed);
        if (parsed.stage === "done") {
          finish(parsed);
        } else if (parsed.stage === "error") {
          fail(new Error(parsed.error || parsed.message || "Analysis pipeline failed."));
        }
      } catch {
        // ignore malformed chunk
      }
    };

    (["queued", "fetching", "detrending", "searching", "classifying", "done", "error"] as const).forEach((evt) => {
      es.addEventListener(evt, handleStage as EventListener);
    });
    es.onmessage = handleStage;

    es.onerror = async () => {
      if (settled) return;
      es.close();
      // Fallback poll in case SSE connection closed on terminal transition
      try {
        for (let attempt = 0; attempt < 30; attempt++) {
          const job = await apiFetch<any>(`/api/analysis/jobs/${jobId}`);
          onEvent?.({
            jobId: job.jobId,
            stage: job.stage,
            progress: job.progress,
            message: job.message,
            targetId: job.targetId,
            error: job.error,
          });
          if (job.stage === "done") {
            settled = true;
            resolve({
              jobId: job.jobId,
              stage: "done",
              progress: 100,
              message: job.message,
              targetId: job.targetId,
            });
            return;
          }
          if (job.stage === "error") {
            settled = true;
            reject(new Error(job.error || job.message || "Analysis failed."));
            return;
          }
          await new Promise((r) => window.setTimeout(r, 400));
        }
        settled = true;
        reject(new Error("Analysis stream timed out."));
      } catch (pollErr: any) {
        settled = true;
        reject(pollErr instanceof Error ? pollErr : new Error("Analysis stream disconnected."));
      }
    };
  });

  const targetId = terminal.targetId || submitted.targetId;
  if (!targetId) {
    throw new Error("Analysis finished without a target ID.");
  }
  return getTarget(targetId);
}

export async function downloadTargetDossier(
  target: any,
  format: "pdf" | "html" | "json",
  mission: string,
  quarter: string,
  trialPeriod: number,
): Promise<string> {
  try {
    const sp = new URLSearchParams({
      format,
      trial_period: String(trialPeriod),
    });
    const res = await fetch(`/api/targets/${encodeURIComponent(target.id)}/dossier?${sp.toString()}`, {
      credentials: "include",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const match = /filename="?([^";]+)"?/i.exec(disp);
    const filename = match?.[1] || `${target.id}-dossier.${format}`;

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return filename;
  } catch {
    return exportTargetDossier(target, mission, quarter, trialPeriod);
  }
}

export async function authSignup(payload: {
  name: string;
  email: string;
  password: string;
  role?: string;
}): Promise<{ user: SessionUser; token: string }> {
  const data = await apiFetch<{ user: SessionUser; token: string }>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ role: "Researcher", ...payload }),
  });
  setAuthToken(data.token);
  return data;
}

export async function authLogin(payload: {
  email: string;
  password: string;
  remember?: boolean;
}): Promise<{ user: SessionUser; token: string }> {
  const data = await apiFetch<{ user: SessionUser; token: string }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ remember: true, ...payload }),
  });
  setAuthToken(data.token);
  return data;
}

export async function authLogout(): Promise<void> {
  setAuthToken(null);
  try {
    await apiFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // ignore offline logout
  }
}

export async function authMe(): Promise<SessionUser | null> {
  try {
    const data = await apiFetch<{ user: SessionUser }>("/api/auth/me");
    return data.user;
  } catch {
    return null;
  }
}
