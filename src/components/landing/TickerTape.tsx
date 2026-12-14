"use client";
import { motion, useReducedMotion } from "motion/react";
import { sampleStocks } from "@/lib/mock";
import { Change } from "./Change";

/** Scrolling ticker tape of the sample stocks. Static under reduce-motion. */
export function TickerTape() {
  const reduce = useReducedMotion();
  const items = [...sampleStocks, ...sampleStocks, ...sampleStocks, ...sampleStocks];
  const row = (key: string) => (
    <ul key={key} className="flex shrink-0 items-center gap-8 pr-8" aria-hidden={key === "b"}>
      {items.map((s, i) => (
        <li key={i} className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="font-mono font-bold">${s.ticker}</span>
          <span className="font-mono">${s.price.toFixed(2)}</span>
          <Change pct={s.changePct} className="text-sm" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="overflow-hidden py-2" aria-label="Sample ticker tape">
      <motion.div
        className="flex w-max"
        animate={reduce ? undefined : { x: ["0%", "-50%"] }}
        transition={{ duration: 28, ease: "linear", repeat: Infinity }}
      >
        {row("a")}
        {row("b")}
      </motion.div>
    </div>
  );
}
