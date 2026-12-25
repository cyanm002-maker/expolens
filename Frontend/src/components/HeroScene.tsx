import { IMAGES } from "../data/images";
import { IconArrowUpRight } from "./Icons";
import { navigate } from "../router";

export function HeroScene() {
  return (
    <div className="group relative w-full overflow-hidden rounded-[16px] border border-line/90 bg-void shadow-[0_50px_120px_-50px_rgba(0,0,0,1)]">
      <div className="relative h-[420px] w-full sm:h-[500px] lg:h-[560px]">
        <img
          src={IMAGES.heroWorld}
          alt="TOI-700 d, an Earth-sized exoplanet candidate"
          className="absolute inset-0 h-full w-full scale-[1.04] object-cover object-[52%_50%] transition-transform duration-[2400ms] ease-out group-hover:scale-[1.08]"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,transparent_30%,rgba(4,8,14,0.55)_100%)]" />
        <div className="absolute inset-0 bg-gradient-to-t from-abyss via-transparent to-abyss/40" />
        <div className="absolute inset-0 bg-gradient-to-r from-abyss/85 via-transparent to-transparent" />

        {/* orbital overlay */}
        <svg viewBox="0 0 800 620" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
          <defs>
            <linearGradient id="hero-orbit" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(200,232,240,0.05)" />
              <stop offset="50%" stopColor="rgba(200,232,240,0.4)" />
              <stop offset="100%" stopColor="rgba(200,232,240,0.06)" />
            </linearGradient>
            <radialGradient id="hero-hz">
              <stop offset="60%" stopColor="rgba(116,227,207,0)" />
              <stop offset="85%" stopColor="rgba(116,227,207,0.14)" />
              <stop offset="100%" stopColor="rgba(116,227,207,0)" />
            </radialGradient>
          </defs>
          <g transform="translate(400 320) rotate(-14)">
            <ellipse rx="292" ry="188" fill="none" stroke="url(#hero-orbit)" strokeWidth="0.9" />
            <ellipse rx="232" ry="148" fill="none" stroke="rgba(200,232,240,0.12)" strokeWidth="0.7" strokeDasharray="2 6" />
            <ellipse rx="150" ry="96" fill="none" stroke="rgba(200,232,240,0.1)" strokeWidth="0.7" />
            <circle r="205" fill="url(#hero-hz)" opacity="0.8" />
            <g>
              <circle r="3.4" fill="#e9a94d" />
              <animateMotion dur="34s" repeatCount="indefinite" path="M 292 0 A 292 188 0 1 1 -292 0 A 292 188 0 1 1 292 0" />
            </g>
            <g>
              <circle r="2.6" fill="#74e3cf" />
              <animateMotion dur="22s" repeatCount="indefinite" path="M -232 0 A 232 148 0 1 0 232 0 A 232 148 0 1 0 -232 0" />
            </g>
            <g>
              <circle r="2" fill="rgba(214,236,246,0.85)" />
              <animateMotion dur="15s" repeatCount="indefinite" path="M 150 0 A 150 96 0 1 1 -150 0 A 150 96 0 1 1 150 0" />
            </g>
          </g>
          <g stroke="rgba(200,232,240,0.35)" strokeWidth="0.8">
            <path d="M 96 108 h 16 M 104 100 v 16" />
            <path d="M 688 512 h 16 M 696 504 v 16" />
          </g>
        </svg>

        {/* HUD top */}
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-4 sm:p-5">
          <div className="flex items-center gap-2 rounded-md border border-white/10 bg-void/50 px-2.5 py-1.5 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-mint animate-pulse-dot" />
            <span className="font-mono text-[8.5px] uppercase tracking-[0.22em] text-mint">Live orrery</span>
          </div>
          <div className="rounded-md border border-white/10 bg-void/55 px-2.5 py-1.5 text-right font-mono text-[8px] uppercase leading-relaxed tracking-[0.18em] text-white/55 backdrop-blur-md">
            TESS · Sector 91
            <br />
            <span className="text-white/30">Epoch 2460612.4</span>
          </div>
        </div>

        {/* planet annotation */}
        <div className="absolute left-[6%] top-[56%] hidden items-center gap-2 sm:flex">
          <span className="h-px w-10 bg-mint/60" />
          <div className="rounded-sm border border-white/10 bg-void/55 px-2 py-1 backdrop-blur-md">
            <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-mint">TOI-700 d</div>
            <div className="mt-0.5 font-mono text-[8px] tracking-[0.12em] text-white/55">R 1.19 R⊕ · Teq 269 K</div>
          </div>
        </div>
        <div className="absolute right-[7%] top-[26%] hidden rounded-sm border border-white/10 bg-void/55 px-2 py-1 text-right backdrop-blur-md sm:block">
          <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-amber/90">Host star</div>
          <div className="mt-0.5 font-mono text-[8px] tracking-[0.12em] text-white/55">M2 V · 3480 K</div>
        </div>

        {/* vertical scale */}
        <div className="absolute right-4 top-1/2 hidden -translate-y-1/2 flex-col items-end gap-1.5 lg:flex">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-1.5">
              <span className="font-mono text-[7.5px] text-white/25">{((5 - i) * 0.2).toFixed(1)}</span>
              <span className="h-px w-2 bg-white/25" />
            </div>
          ))}
          <span className="mt-1 font-mono text-[7px] uppercase tracking-[0.2em] text-white/25">AU</span>
        </div>

        {/* bottom readout */}
        <div className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-gradient-to-t from-void/95 to-void/40 backdrop-blur-[2px]">
          <div className="grid grid-cols-3 divide-x divide-white/10">
            {[
              { k: "Habitable zone", v: "0.19 – 0.58 AU" },
              { k: "Planets", v: "4 of 5" },
              { k: "Transit depth", v: "1,060 ppm" },
            ].map((r) => (
              <div key={r.k} className="px-3 py-3 sm:px-4">
                <div className="font-mono text-[7.5px] uppercase tracking-[0.16em] text-white/35">{r.k}</div>
                <div className="mt-1 font-mono text-[10.5px] tabular text-white/80 sm:text-[11px]">{r.v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* open button */}
        <button
          onClick={() => navigate("explorer")}
          className="absolute bottom-[86px] right-4 hidden items-center gap-1.5 rounded-md border border-white/15 bg-void/55 px-2.5 py-1.5 font-mono text-[8.5px] uppercase tracking-[0.16em] text-white/70 backdrop-blur-md transition hover:border-mint/40 hover:text-mint sm:flex"
          aria-label="Open planetary system"
        >
          Open system <IconArrowUpRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
