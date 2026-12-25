import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "../utils/cn";
import { IconCheck } from "./Icons";

export type PipelineStatus =
  | "idle"
  | "fetching"
  | "detrending"
  | "searching"
  | "classifying"
  | "done"
  | "error";

export const PIPELINE_STAGES = [
  { key: "fetching", label: "1. Fetching MAST" },
  { key: "detrending", label: "2. Detrending" },
  { key: "searching", label: "3. BLS Search" },
  { key: "classifying", label: "4. Classifying" },
] as const;

const STAGE_INDEX: Record<string, number> = PIPELINE_STAGES.reduce(
  (acc, stage, idx) => ({ ...acc, [stage.key]: idx }),
  {},
);

export function PipelineTelemetry({
  status = "idle",
  errorMessage,
  onRetry,
}: {
  status?: PipelineStatus;
  errorMessage?: string;
  onRetry?: () => void;
}) {
  const shouldReduceMotion = useReducedMotion();
  const isVisible = status !== "idle";
  const isRunning = Object.prototype.hasOwnProperty.call(STAGE_INDEX, status);

  const [elapsedSec, setElapsedSec] = useState(0);
  const startTimeRef = useRef<number | null>(null);
  const lastActiveStageRef = useRef(0);

  useEffect(() => {
    if (isRunning) {
      lastActiveStageRef.current = STAGE_INDEX[status];
    }
  }, [isRunning, status]);

  useEffect(() => {
    if (status === "idle") {
      startTimeRef.current = null;
      setElapsedSec(0);
      return;
    }

    if (isRunning) {
      if (startTimeRef.current === null) {
        startTimeRef.current = performance.now();
        setElapsedSec(0);
      }
      const id = window.setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsedSec((performance.now() - startTimeRef.current) / 1000);
        }
      }, 100);
      return () => window.clearInterval(id);
    }

    if (startTimeRef.current !== null) {
      setElapsedSec((performance.now() - startTimeRef.current) / 1000);
      startTimeRef.current = null;
    }
  }, [isRunning, status]);

  const getStageState = (idx: number) => {
    if (status === "done") return "complete";
    if (status === "error") {
      if (idx < lastActiveStageRef.current) return "complete";
      if (idx === lastActiveStageRef.current) return "error";
      return "pending";
    }
    if (isRunning) {
      const currentIdx = STAGE_INDEX[status];
      if (idx < currentIdx) return "complete";
      if (idx === currentIdx) return "active";
      return "pending";
    }
    return "pending";
  };

  const formattedElapsed = `${elapsedSec.toFixed(1)}s`;

  return (
    <AnimatePresence initial={false}>
      {isVisible && (
        <motion.div
          key="pipeline-telemetry"
          role="region"
          aria-label="Multi-stage pipeline telemetry"
          aria-live="polite"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden border-b border-line/80 bg-void/85 backdrop-blur-md"
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3 sm:px-8">
            <div className="flex flex-1 flex-wrap items-center gap-2 sm:gap-3" role="list">
              {PIPELINE_STAGES.map((stage, idx) => {
                const state = getStageState(idx);
                const isLast = idx === PIPELINE_STAGES.length - 1;
                return (
                  <div key={stage.key} className="flex items-center gap-2 sm:gap-3" role="listitem">
                    <div
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] transition-colors",
                        state === "complete" && "border-mint/30 bg-mint/[0.08] text-mint",
                        state === "active" && "border-ice/40 bg-ice/[0.1] text-ink",
                        state === "error" && "border-ember/45 bg-ember/[0.1] text-ember",
                        state === "pending" && "border-line/70 bg-panel/40 text-dim",
                      )}
                    >
                      {state === "complete" && <IconCheck className="h-3 w-3 text-mint" />}
                      {state === "active" && (
                        <span className="h-2 w-2 rounded-full bg-mint animate-pulse-dot" />
                      )}
                      {state === "error" && (
                        <span className="h-2 w-2 rounded-full bg-ember" />
                      )}
                      {state === "pending" && (
                        <span className="h-2 w-2 rounded-full border border-dim/60" />
                      )}
                      <span>{stage.label}</span>
                      {state === "error" && errorMessage && (
                        <span className="ml-1 text-[8.5px] text-ember/90">{errorMessage}</span>
                      )}
                      {state === "error" && onRetry && (
                        <button
                          type="button"
                          onClick={onRetry}
                          className="ml-1 underline underline-offset-2 hover:text-ink"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                    {!isLast && (
                      <div className="hidden h-px w-6 overflow-hidden bg-line/70 sm:block">
                        <div
                          className={cn(
                            "h-full transition-all duration-300",
                            state === "complete" ? "w-full bg-mint/70" : "w-0 bg-mint/30",
                          )}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              {status === "done" && (
                <span className="badge border-mint/30 bg-mint/10 text-mint">
                  Complete · {formattedElapsed}
                </span>
              )}
              <span
                className={cn(
                  "font-mono text-[10px] tabular uppercase tracking-[0.14em]",
                  status === "done" ? "text-mint" : status === "error" ? "text-ember" : "text-muted",
                )}
              >
                {formattedElapsed}
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
