"use client";
import { useState, useTransition, type FormEvent } from "react";
import { changeTicker, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { TICKER_WAIT_DAYS, cleanTicker, tickerSchema } from "@/lib/account-rules";
import { FormMessage } from "./AuthCard";
import { tickerHint, tickerProblem, useTickerStatus } from "./ticker-status";

const Ticker = ({ children }: { children: string }) => <span className="font-mono font-bold">${children}</span>;

/** Change your ticker, once every 30 days. Asks first, because it can't be undone until then. */
export function TickerSettings({ current, daysLeft }: { current: string; daysLeft: number }) {
  const [ticker, setTicker] = useState("");
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<FormState>({});
  const [pending, start] = useTransition();
  const status = useTickerStatus(ticker === current ? "" : ticker);
  const problem = ticker === current ? "That's already your ticker." : tickerProblem(status);

  function ask(event: FormEvent) {
    event.preventDefault();
    const error = tickerSchema.safeParse(ticker).error?.issues[0].message ?? problem;
    setResult(error ? { fields: { ticker: error } } : {});
    setAsking(!error);
  }

  function confirm() {
    start(async () => {
      const answer = await changeTicker(ticker);
      setResult(answer);
      setAsking(false);
      if (answer.notice) setTicker("");
    });
  }

  return (
    <section>
      <h2 className="text-3xl">Your ticker</h2>
      <p className="mt-2 font-mono text-4xl font-bold">${current}</p>
      {daysLeft > 0 ? (
        <p className="mt-4 text-xl leading-snug">
          You can change it again in <span className="font-mono text-lg font-bold">{daysLeft}</span> {daysLeft === 1 ? "day" : "days"}. Tickers can change once every {TICKER_WAIT_DAYS} days.
        </p>
      ) : asking ? (
        <div className="mt-4" role="group" aria-label="Confirm ticker change">
          <p className="text-xl leading-snug">
            Change <Ticker>{current}</Ticker> to <Ticker>{ticker}</Ticker>? You can&apos;t change it again for {TICKER_WAIT_DAYS} days. We&apos;ll hold <Ticker>{current}</Ticker> for that long, then anyone can claim it.
          </p>
          <div className="mt-5 flex flex-wrap gap-4">
            <ActionButton seed="confirm-ticker" disabled={pending} onClick={confirm} autoFocus>
              {pending ? (
                "Changing…"
              ) : (
                <span>
                  Change to <Ticker>{ticker}</Ticker>
                </span>
              )}
            </ActionButton>
            <ActionButton variant="ghost" seed="keep-ticker" disabled={pending} onClick={() => setAsking(false)}>
              <span>
                Keep <Ticker>{current}</Ticker>
              </span>
            </ActionButton>
          </div>
        </div>
      ) : (
        <form onSubmit={ask} noValidate className="mt-4">
          <p className="mb-4 text-xl leading-snug">You can change it once every {TICKER_WAIT_DAYS} days. Your avatar stays the same.</p>
          <SketchField
            label="New ticker"
            name="ticker"
            prefix="$"
            mono
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={ticker}
            onChange={(e) => {
              setTicker(cleanTicker(e.target.value));
              setResult({});
            }}
            error={result.fields?.ticker ?? problem}
            hint={tickerHint(ticker, status)}
          />
          <ActionButton type="submit" seed="change-ticker" className="mt-3">
            Change ticker
          </ActionButton>
        </form>
      )}
      <div className="mt-4 [&>p]:text-left">
        <FormMessage error={result.error} notice={result.notice} />
      </div>
    </section>
  );
}
