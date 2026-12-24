"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/utils/classname";

const nf = new Intl.NumberFormat("id-ID");
const DELTA_VISIBLE_MS = 2500;

type Change = {
  value: number;
  previous: number;
  delta: number;
  seq: number;
  resetKey?: string;
};

/**
 * Odometer-style number: digits roll up when the value grows and down when it shrinks,
 * with a short-lived "+3" / "−2" chip so a live change is noticed without staring at the card.
 */
export function RollingNumber({
  value,
  className,
  showDelta = true,
  resetKey,
}: {
  value: number;
  className?: string;
  showDelta?: boolean;
  /** Change it when the number means something else (e.g. a new period) so no "+N" chip appears. */
  resetKey?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [change, setChange] = useState<Change>({
    value,
    previous: value,
    delta: 0,
    seq: 0,
    resetKey,
  });
  // The chip shows for the latest change until its timer marks that change as seen.
  const [seenSeq, setSeenSeq] = useState(0);

  // Derived from the previous render's value (React's "adjust state on prop change" pattern).
  if (resetKey !== change.resetKey) {
    setChange({
      value,
      previous: change.value,
      delta: 0,
      seq: change.seq,
      resetKey,
    });
  } else if (value !== change.value) {
    setChange({
      value,
      previous: change.value,
      delta: value - change.value,
      seq: change.seq + 1,
      resetKey,
    });
  }

  useEffect(() => {
    if (change.seq === 0 || change.delta === 0) return;
    const timer = setTimeout(() => setSeenSeq(change.seq), DELTA_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [change.seq, change.delta]);

  const deltaVisible =
    change.seq > 0 && change.delta !== 0 && seenSeq !== change.seq;

  const text = nf.format(value);
  const up = change.value >= change.previous;

  return (
    <span
      className={cn("relative inline-flex items-baseline gap-2", className)}
    >
      <span
        className="inline-flex overflow-hidden tabular-nums"
        aria-label={text}
        role="text"
      >
        {reduceMotion
          ? text
          : // Keyed from the right so units stay in their column when the number gains a digit.
            text.split("").map((char, i, all) => (
              <span
                key={all.length - i}
                className="relative inline-block"
                aria-hidden
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={char}
                    className="inline-block"
                    initial={{ y: up ? "100%" : "-100%", opacity: 0 }}
                    animate={{ y: "0%", opacity: 1 }}
                    exit={{ y: up ? "-100%" : "100%", opacity: 0 }}
                    transition={{
                      type: "spring",
                      stiffness: 380,
                      damping: 32,
                      mass: 0.6,
                    }}
                  >
                    {char}
                  </motion.span>
                </AnimatePresence>
              </span>
            ))}
      </span>
      {showDelta ? (
        <AnimatePresence>
          {deltaVisible ? (
            <motion.span
              key={change.seq}
              initial={reduceMotion ? false : { opacity: 0, y: up ? 6 : -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={cn(
                "inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                change.delta > 0
                  ? "bg-success/10 text-success"
                  : "bg-destructive/10 text-destructive",
              )}
            >
              {change.delta > 0 ? "▲" : "▼"} {nf.format(Math.abs(change.delta))}
            </motion.span>
          ) : null}
        </AnimatePresence>
      ) : null}
    </span>
  );
}
