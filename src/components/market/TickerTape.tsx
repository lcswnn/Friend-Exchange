"use client";
import { motion, useReducedMotion } from "motion/react";
import { Change } from "./Change";

export type TapeItem = { ticker: string; price: number; changePct: number };

/** Scrolling ticker tape. Static under reduce-motion. */
export function TickerTape({ items, label }: { items: TapeItem[]; label: string }) {
  const reduce = useReducedMotion();
  // Enough copies to fill a wide screen, then the whole row twice so it can loop.
  const row = Array.from({ length: Math.ceil(12 / Math.max(1, items.length)) }, () => items).flat();
  const list = (key: string) => (
    <ul key={key} className="flex shrink-0 items-center gap-8 pr-8" aria-hidden={key === "b"}>
      {row.map((s, i) => (
        <li key={i} className="flex items-baseline gap-2 whitespace-nowrap" aria-hidden={i >= items.length || undefined}>
          <span className="font-mono font-bold">${s.ticker}</span>
          <span className="font-mono">${s.price.toFixed(2)}</span>
          <Change pct={s.changePct} className="text-sm" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="overflow-hidden py-2" role="region" aria-label={label}>
      <motion.div
        className="flex w-max"
        animate={reduce ? undefined : { x: ["0%", "-50%"] }}
        transition={{ duration: row.length * 2.4, ease: "linear", repeat: Infinity }}
      >
        {list("a")}
        {list("b")}
      </motion.div>
    </div>
  );
}
