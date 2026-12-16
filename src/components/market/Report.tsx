"use client";
import { useState, useTransition, type ReactNode } from "react";
import { report, reportNews } from "@/app/(market)/actions";
import { REPORT_REASONS, type ReportReason } from "@/lib/exchange-rules";
import type { Stock } from "@/lib/market";
import { useMarket } from "./MarketProvider";

const link = "relative cursor-pointer rounded underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:outline-2 focus-visible:outline-ink";

/** Tells the app's owner about a person, or about a reason (`trade`) or news they wrote. Asks what's wrong first, so one stray tap sends nothing. */
export function Report({ person, trade, news, label = "Report", before }: { person: Stock; trade?: number; news?: number; label?: string; /** Goes in front while this is on the same line as other text. */ before?: ReactNode }) {
  const { exchange } = useMarket();
  const [step, setStep] = useState<"closed" | "asking" | "sent" | "failed">("closed");
  const [pending, start] = useTransition();

  const send = (reason: ReportReason) =>
    start(async () => {
      const done = news ? await reportNews(news, reason) : await report({ exchange: exchange.id, person: person.id, trade: trade ?? null, reason });
      setStep(done.error ? "failed" : "sent");
    });

  if (step === "sent" || step === "failed") {
    return (
      <>
        {before}
        <span role="status">{step === "sent" ? "Reported. Thanks for telling us." : "That didn't send. Try again later."}</span>
      </>
    );
  }
  if (step === "closed") {
    return (
      <>
        {before}
        <button type="button" onClick={() => setStep("asking")} aria-label={trade || news ? `Report what ${person.name} wrote` : `Report ${person.name}`} className={link}>
          {label}
        </button>
      </>
    );
  }
  return (
    <span role="group" aria-label="What's wrong?" className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-5 text-lg">
      <span className="w-full leading-none">What&apos;s wrong?</span>
      {Object.entries(REPORT_REASONS).map(([reason, words]) => (
        <button key={reason} type="button" disabled={pending} onClick={() => send(reason as ReportReason)} className={link}>
          {words}
        </button>
      ))}
      <button type="button" disabled={pending} onClick={() => setStep("closed")} className={link}>
        Cancel
      </button>
    </span>
  );
}
