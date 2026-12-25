import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "../utils/cn";
import { mulberry32 } from "../utils/random";
import { IconOrbit, IconX } from "./Icons";
import { HZ_LABEL, HZ_TONE, type HzStatus } from "../data/catalog";

export function Reveal({
  children,
  delay = 0,
  className,
  axis = "y",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  axis?: "y" | "x";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={cn("min-w-0 w-full", axis === "y" ? "reveal" : "reveal-x", inView && "is-in", className)}
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="relative grid h-8 w-8 place-items-center text-mint">
        <IconOrbit className="h-8 w-8" strokeWidth={1.15} />
      </span>
      <span className="flex flex-col leading-none">
        <span className="font-display text-[22px] leading-none tracking-tight text-ink">ExoLens</span>
        {!compact && (
          <span className="mt-1 font-mono text-[8px] uppercase tracking-[0.34em] text-dim">
            Research Platform
          </span>
        )}
      </span>
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  align = "left",
  className,
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-5 md:flex-row md:items-end md:justify-between",
        align === "center" && "md:flex-col md:items-center md:text-center",
        className,
      )}
    >
      <div className={cn("max-w-2xl", align === "center" && "mx-auto")}>
        <div className="eyebrow mb-4 flex items-center gap-3" style={{ justifyContent: align === "center" ? "center" : "flex-start" }}>
          <span className="h-px w-7 bg-mint/50" />
          {eyebrow}
          {align === "center" && <span className="h-px w-7 bg-mint/50" />}
        </div>
        <h2 className="font-display text-[34px] leading-[1.08] text-ink sm:text-[42px] lg:text-[48px]">
          {title}
        </h2>
        {description && (
          <p className="mt-4 max-w-xl text-[14.5px] leading-relaxed text-muted">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function HZBadge({ status, className }: { status: HzStatus; className?: string }) {
  const tone = HZ_TONE[status];
  return (
    <span className={cn("badge backdrop-blur-sm", tone.bg, tone.border, tone.text, className)}>
      <span className={cn("h-1 w-1 rounded-full", tone.dot)} />
      {HZ_LABEL[status]}
    </span>
  );
}

export function ConfidenceMeter({ value, className }: { value: number; className?: string }) {
  const pct = Math.round(value * 100);
  const tone = pct >= 85 ? "bg-mint" : pct >= 65 ? "bg-amber" : "bg-dim";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-[3px] w-16 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={cn("h-full rounded-full transition-[width] duration-700", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="font-mono text-[10px] tabular text-muted">{pct}%</span>
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = "ink",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  tone?: "ink" | "mint" | "amber";
}) {
  return (
    <div>
      <div className="mono-label mb-2">{label}</div>
      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "font-display text-[30px] leading-none tabular",
            tone === "mint" && "text-mint",
            tone === "amber" && "text-amber",
            tone === "ink" && "text-ink",
          )}
        >
          {value}
        </span>
        {unit && <span className="font-mono text-[10px] text-dim">{unit}</span>}
      </div>
      {hint && <div className="mt-2 text-[11px] text-dim">{hint}</div>}
    </div>
  );
}

export function Starfield({ count = 110, className }: { count?: number; className?: string }) {
  const stars = useRef(
    (() => {
      const rnd = mulberry32(99);
      return Array.from({ length: count }, () => ({
        x: rnd() * 100,
        y: rnd() * 100,
        r: rnd() * 1.5 + 0.3,
        o: rnd() * 0.6 + 0.15,
        d: rnd() * 6,
        dur: 4 + rnd() * 6,
      }));
    })(),
  );
  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {stars.current.map((s, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-white animate-breathe"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.r,
            height: s.r,
            opacity: s.o,
            animationDelay: `${s.d}s`,
            animationDuration: `${s.dur}s`,
          }}
        />
      ))}
    </div>
  );
}

export function PlanetThumb({
  src,
  size = 40,
  className,
  ring = true,
}: {
  src: string;
  size?: number;
  className?: string;
  ring?: boolean;
}) {
  return (
    <span
      className={cn("relative inline-block shrink-0 overflow-hidden rounded-full bg-void", className)}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt=""
        className="h-full w-full scale-[1.15] object-cover"
        style={{ filter: "saturate(1.02) contrast(1.06) brightness(1.28)" }}
      />
      <span
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background:
            "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.16), transparent 45%), radial-gradient(circle at 70% 75%, rgba(0,0,0,0.5), transparent 62%)",
        }}
      />
      {ring && (
        <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/15" />
      )}
    </span>
  );
}

export function CountUp({
  to,
  decimals = 0,
  duration = 1600,
  suffix = "",
  prefix = "",
}: {
  to: number;
  decimals?: number;
  duration?: number;
  suffix?: string;
  prefix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || started.current) return;
        started.current = true;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          setValue(to);
          io.disconnect();
          return;
        }
        const t0 = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          setValue(to * eased);
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.disconnect();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [to, duration]);
  return (
    <span ref={ref} className="tabular">
      {prefix}
      {value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

export function Drawer({
  open,
  onClose,
  children,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  label: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <div className={cn("fixed inset-0 z-[80]", !open && "pointer-events-none")} aria-hidden={!open}>
      <div
        className={cn(
          "absolute inset-0 bg-void/70 backdrop-blur-[3px] transition-opacity duration-500",
          open ? "opacity-100" : "opacity-0",
        )}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label={label}
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-[560px] flex-col border-l border-line bg-abyss/95 shadow-[-40px_0_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
          open ? "translate-x-0" : "translate-x-full",
        )}
      >
        <button
          onClick={onClose}
          aria-label="Close panel"
          className="absolute right-5 top-5 z-10 grid h-8 w-8 place-items-center rounded-md border border-line bg-panel/80 text-muted transition hover:border-mint/40 hover:text-mint"
        >
          <IconX className="h-4 w-4" />
        </button>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-line/70", className)} />;
}
