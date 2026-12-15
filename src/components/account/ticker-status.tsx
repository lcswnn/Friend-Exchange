"use client";
import { useEffect, useState } from "react";
import { checkTicker, type TickerStatus } from "@/app/(account)/actions";

const CHECK_DELAY_MS = 350;

type Live = TickerStatus | "checking" | null;

/** Asks the server about a ticker shortly after typing stops. Late answers for older text are ignored. */
export function useTickerStatus(ticker: string): Live {
  const [answer, setAnswer] = useState<{ ticker: string; status: TickerStatus } | null>(null);
  useEffect(() => {
    if (ticker.length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const status = await checkTicker(ticker).catch(() => "unknown" as const);
      if (!stale) setAnswer({ ticker, status });
    }, CHECK_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [ticker]);
  if (ticker.length < 2) return null;
  return answer?.ticker === ticker ? answer.status : "checking";
}

export function tickerProblem(status: Live): string | undefined {
  if (status === "taken") return "Taken. Try another.";
  if (status === "blocked") return "That ticker's off the exchange. Try another.";
  return undefined;
}

export function tickerHint(ticker: string, status: Live) {
  if (status === "checking") return "Checking…";
  if (status === "available")
    return (
      <>
        <span className="font-mono font-bold">${ticker}</span> is yours if you want it.
      </>
    );
  return "2 to 5 letters.";
}
