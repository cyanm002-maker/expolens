import { useEffect, useState } from "react";
import { authLogin, authSignup } from "../api/client";
import { IMAGES } from "../data/images";
import { Logo } from "../components/ui";
import {
  IconArrowRight,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
  IconNasa,
  IconUser,
} from "../components/Icons";
import { navigate } from "../router";
import { cn } from "../utils/cn";
import type { SessionUser } from "../utils/dossier";

export default function Auth({
  params,
  onLogin,
}: {
  params: URLSearchParams;
  onLogin?: (profile: SessionUser & { remember?: boolean }) => void;
}) {
  const initialMode = params.get("mode") === "signup" ? "signup" : "signin";
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success">("idle");

  useEffect(() => {
    setMode(initialMode);
    setError("");
    setInfo("");
    setStatus("idle");
  }, [initialMode]);

  const finishLogin = (profile: SessionUser & { remember?: boolean }) => {
    setStatus("loading");
    window.setTimeout(() => {
      onLogin?.(profile);
      setStatus("success");
      window.setTimeout(() => navigate("portal"), 600);
    }, 350);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setError("Enter a valid institutional or personal email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must contain at least 6 characters.");
      return;
    }
    if (mode === "signup" && name.trim().length < 2) {
      setError("Enter your full name to create a research account.");
      return;
    }

    setStatus("loading");
    try {
      const authRes =
        mode === "signup"
          ? await authSignup({ name: name.trim(), email: email.trim(), password, role: "Researcher" })
          : await authLogin({ email: email.trim(), password, remember });
      onLogin?.({ ...authRes.user, remember });
      setStatus("success");
      window.setTimeout(() => navigate("portal"), 600);
      return;
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : "Authentication failed.";
      const looksOffline = msg.includes("Failed to fetch") || msg.includes("HTTP 502") || msg.includes("504");
      if (!looksOffline) {
        setStatus("idle");
        setError(msg);
        return;
      }
      // Graceful offline fallback when backend isn't running
      const inferredName = email
        .split("@")[0]
        .replace(/[._-]+/g, " ")
        .split(" ")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      finishLogin({
        name: mode === "signup" ? name.trim() : inferredName || "Researcher",
        email: email.trim(),
        role: "Researcher",
        remember,
      });
    }
  };

  const handleDemoNasa = () => {
    finishLogin({
      name: "Dr. Mara Gellert",
      email: "mara.gellert@exolens.demo",
      role: "Astrophysicist",
      remember: true,
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-16 pt-24 sm:px-8 lg:pt-28">
      <div className="grid overflow-hidden rounded-[16px] border border-line bg-panel/40 shadow-[0_50px_120px_-60px_rgba(0,0,0,1)] lg:min-h-[calc(100vh-176px)] lg:grid-cols-[1.05fr_0.95fr]">
        {/* visual side */}
        <div className="relative hidden min-h-[420px] overflow-hidden lg:block">
          <img src={IMAGES.observatory} alt="Mountain observatory beneath the Milky Way" className="absolute inset-0 h-full w-full object-cover object-[38%_55%] brightness-110 contrast-110 saturate-110" />
          <div className="absolute inset-0 bg-gradient-to-t from-abyss via-abyss/35 to-abyss/55" />
          <div className="absolute inset-0 bg-gradient-to-r from-abyss/85 via-abyss/15 to-abyss/45" />
          <div className="relative flex h-full flex-col justify-between p-8">
            <button onClick={() => navigate("home")} className="w-fit">
              <Logo />
            </button>
            <div>
              <div className="font-display text-[34px] leading-[1.1] text-ink">
                Research. Discover.
                <br />
                <em className="italic text-mint-soft">Advance.</em>
              </div>
              <p className="mt-4 max-w-sm text-[12.5px] leading-relaxed text-white/55">
                Access validated mission data, run signal analysis and follow candidates from
                first detection to peer review.
              </p>
              <div className="mt-8 border-t border-white/10 pt-5">
                <p className="font-display text-[17px] italic leading-relaxed text-white/70">
                  “The universe is under no obligation to make sense to us — but it rewards
                  careful observation.”
                </p>
                <div className="mt-3 font-mono text-[8.5px] uppercase tracking-[0.18em] text-white/35">
                  ExoLens research note · 2026
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[8px] uppercase tracking-[0.16em] text-white/35">
              <span>Kepler</span>
              <span>TESS</span>
              <span>Gaia DR3</span>
              <span>JWST</span>
              <span>ESO</span>
            </div>
          </div>
        </div>

        {/* form side */}
        <div className="relative flex items-center justify-center bg-gradient-to-b from-panel/60 to-abyss/80 p-6 sm:p-10 lg:p-12">
          <div className="w-full max-w-[404px]">
            <div className="mb-6 flex items-center gap-2 lg:hidden">
              <Logo compact />
            </div>

            <div className="seg mb-7 grid w-full grid-cols-2">
              <button data-active={mode === "signin"} onClick={() => { setMode("signin"); setError(""); setInfo(""); }}>
                Sign in
              </button>
              <button data-active={mode === "signup"} onClick={() => { setMode("signup"); setError(""); setInfo(""); }}>
                Create account
              </button>
            </div>

            <h1 className="font-display text-[36px] leading-none text-ink">
              {mode === "signin" ? "Welcome Back" : "Join ExoLens"}
            </h1>
            <p className="mt-3 text-[12.5px] leading-relaxed text-muted">
              {mode === "signin"
                ? "Sign in to continue your astronomical research."
                : "Create a research workspace and ingest mission data."}
            </p>

            {status === "success" ? (
              <div className="mt-8 flex flex-col items-center gap-3 rounded-md border border-mint/25 bg-mint/[0.06] p-8 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-full border border-mint/40 bg-mint/10 text-mint">
                  <IconCheck className="h-5 w-5" />
                </span>
                <div className="text-[13px] text-ink">
                  {mode === "signin" ? "Authenticated" : "Workspace created"}
                </div>
                <p className="text-[11.5px] text-muted">Opening your research portal…</p>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-7 space-y-3.5" noValidate>
                {mode === "signup" && (
                  <div className="relative">
                    <IconUser className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      className="field pl-9"
                      autoComplete="name"
                    />
                  </div>
                )}
                <div className="relative">
                  <IconMail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="field pl-9"
                    autoComplete="email"
                  />
                </div>
                <div className="relative">
                  <IconLock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dim" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="field pl-9 pr-10"
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-dim transition hover:text-mint"
                  >
                    {showPassword ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
                  </button>
                </div>

                {mode === "signin" && (
                  <div className="flex items-center justify-between pt-1">
                    <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-muted">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="h-3.5 w-3.5 cursor-pointer appearance-none rounded-[3px] border border-line bg-void/60 checked:border-mint checked:bg-mint"
                      />
                      Remember me
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setInfo("Demo mode: no backend email reset is configured. Sign in with any valid email + 6-character password, or use Continue with NASA below.");
                      }}
                      className="text-[11.5px] text-mint/90 transition hover:text-mint"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {error && (
                  <div className="rounded-md border border-ember/30 bg-ember/[0.08] px-3 py-2 text-[11px] text-ember">
                    {error}
                  </div>
                )}
                {info && (
                  <div className="rounded-md border border-ice/30 bg-ice/[0.08] px-3 py-2 text-[11px] text-ice">
                    {info}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={status === "loading"}
                  className={cn("btn btn-primary w-full !py-2.5", status === "loading" && "opacity-80")}
                >
                  {status === "loading" ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border border-void/30 border-t-void" />
                      Authenticating…
                    </>
                  ) : (
                    <>
                      {mode === "signin" ? "Sign in" : "Create research account"}
                      <IconArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <div className="flex items-center gap-3 py-2">
                  <span className="h-px flex-1 bg-line/80" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-dim">or</span>
                  <span className="h-px flex-1 bg-line/80" />
                </div>

                <button
                  type="button"
                  onClick={handleDemoNasa}
                  disabled={status === "loading"}
                  className="btn btn-quiet w-full !py-2.5"
                >
                  <IconNasa className="h-4 w-4 text-ice" /> Continue with NASA
                </button>

                <p className="pt-2 text-center text-[11px] text-dim">
                  {mode === "signin" ? "Don’t have an account?" : "Already have an account?"}{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode(mode === "signin" ? "signup" : "signin");
                      setError("");
                      setInfo("");
                    }}
                    className="text-mint transition hover:text-mint-soft"
                  >
                    {mode === "signin" ? "Sign up" : "Sign in"}
                  </button>
                </p>
                <p className="pt-2 text-center font-mono text-[8px] uppercase leading-relaxed tracking-[0.12em] text-dim/70">
                  Connected to ExoLens FastAPI auth · offline demo fallback available
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
