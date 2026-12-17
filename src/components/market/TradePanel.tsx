"use client";
import { useEffect, useState, useTransition } from "react";
import { getQuote, placeTrade, type Filled, type Quote } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { SketchField } from "@/components/sketch/SketchField";
import { CAPTION_MAX, type Order } from "@/lib/exchange-rules";
import { priceOf, type Stock } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { hourText, timeLeft } from "@/lib/props";
import { theme } from "@/lib/theme";
import { useMarket } from "./MarketProvider";

const QUOTE_DELAY_MS = 200;
const FIRST_ORDER = 5;

const sharesText = (n: number) => (n === 1 ? "1 share" : `${n.toLocaleString("en-US")} shares`);
const money = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n * 100).toFixed(Math.abs(n) < 0.001 ? 2 : 1)}%`;
const exact = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const newKey = () => crypto.randomUUID();

/** Back someone, or back out: pick a number of shares, see the chips, press the button. On your own stock you can only back out. */
export function TradePanel({ stock }: { stock: Stock }) {
  const { exchange, me, aiOn } = useMarket();
  const held = exchange.holdings.find((h) => h.id === stock.id)?.shares ?? 0;
  const own = stock.id === me;
  const [wanted, setWanted] = useState<Order["side"]>("back");
  const side = own ? "out" : held ? wanted : "back";
  const [typed, setTyped] = useState(String(own && held ? Math.min(FIRST_ORDER, held) : FIRST_ORDER));
  const [caption, setCaption] = useState("");
  const [result, setResult] = useState<{ error?: string; notice?: string; filled?: Filled & { side: Order["side"]; shown: number } }>({});
  const [pending, start] = useTransition();
  // One id per order. A retry after a dropped connection sends the same one, so the order can't fill twice.
  const [key, setKey] = useState(newKey);

  const shares = Number(typed) || 0;
  const order: Order = { exchange: exchange.id, person: stock.id, side, shares };
  // The price is part of what's asked, so a quote is checked again whenever the price moves.
  const quote = useQuote(order, priceOf(stock));
  const ticker = <span className="font-mono font-bold">${stock.ticker}</span>;

  const closed = stock.blocksMe
    ? { title: <>You can&apos;t trade {ticker}</>, why: "They've chosen who can trade them." }
    : stock.frozen
      ? { title: <>{ticker} is frozen</>, why: own ? "Nobody can trade it until you unfreeze it from the Exchanges tab." : `${stock.name} has stopped trading on their stock for now.` }
      : null;
  if (closed) {
    return (
      <Sketch key="closed" seed="trade-closed" fill={theme.paper} className="mt-6 p-5">
        <h2 className="text-2xl">{closed.title}</h2>
        <p className="mt-1 text-lg leading-snug">{closed.why}</p>
      </Sketch>
    );
  }

  if (stock.haltedMinutes !== null) {
    const minutes = Math.max(1, Math.ceil(stock.haltedMinutes));
    return (
      <Sketch key="paused" seed="trade-paused" fill={theme.paper} className="mt-6 p-5">
        <h2 className="text-2xl">Trading on {ticker} is paused</h2>
        <p className="mt-1 text-lg leading-snug">
          {stock.pileOn ? "Several people backed out at once" : `The price moved more than ${priceRules.haltSwing * 100}% in a day`}, so everyone gets a breather. It opens again in {minutes === 1 ? "a minute" : `${minutes} minutes`}.
        </p>
      </Sketch>
    );
  }

  if (exchange.opensIn !== null && !(own && !held)) {
    return (
      <Sketch key="after-hours" seed="trade-hours" fill={theme.paper} className="mt-6 p-5">
        <h2 className="text-2xl">Trading&apos;s closed for the night</h2>
        <p className="mt-1 text-lg leading-snug">
          It opens in {timeLeft(exchange.opensIn)}, and runs from {hourText(exchange.openHour)} to {hourText(exchange.closeHour)} every day.{held > 0 && !own && ` You have ${sharesText(held)} of $${stock.ticker}.`}
        </p>
      </Sketch>
    );
  }

  if (own && !held) {
    return (
      <p role="status" className="mt-6 text-xl leading-snug">
        {result.notice ?? "This is you. Only your friends can back you."}
      </p>
    );
  }

  function choose(next: Order["side"]) {
    setWanted(next);
    setTyped(String(next === "out" ? Math.min(FIRST_ORDER, held) : FIRST_ORDER));
    setResult({});
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!quote?.chips) return;
    const shown = quote.chips;
    start(async () => {
      let done: Awaited<ReturnType<typeof placeTrade>>;
      try {
        done = await placeTrade({ ...order, caption, shown, key });
      } catch {
        // Nothing came back, so it may or may not have filled. Pressing again sends the same key and can't trade twice.
        return setResult({ error: "We lost the connection. Press the button again: it won't trade twice." });
      }
      setKey(newKey());
      if ("error" in done) return setResult({ error: done.error });
      setCaption("");
      setTyped(String(side === "out" && done.shares ? Math.min(FIRST_ORDER, done.shares) : FIRST_ORDER));
      if (!done.shares) setWanted("back");
      setResult({
        filled: { ...done, side, shown },
        notice:
          side === "back"
            ? `You're backing $${stock.ticker} with ${sharesText(done.shares)}.`
            : done.shares ? `You're still backing $${stock.ticker} with ${sharesText(done.shares)}.` : `You're not backing $${stock.ticker} any more.`,
      });
    });
  }

  const tooMany = quote !== null && (shares > quote.max || quote.chips === null);
  const ready = quote !== null && shares > 0 && !tooMany;

  return (
    <Sketch key="open" as="section" seed="trade" fill={theme.paper} className="mt-6 p-4 sm:p-5" aria-label={`Trade $${stock.ticker}`}>
      {held > 0 && !own && (
        <div role="group" aria-label="What to do" className="mb-3 flex gap-2">
          {(["back", "out"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === side}
              onClick={() => choose(s)}
              className="relative isolate min-h-11 cursor-pointer rounded px-4 text-xl underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
            >
              {s === side && <Sketch as="span" aria-hidden shape="highlight" seed={`side-${s}`} fill={theme.green} roughness={2} className="absolute inset-x-1 inset-y-1 -z-10" />}
              {s === "back" ? "Back more" : "Back out"}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} noValidate>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <Shares typed={typed} max={quote?.max ?? null} onChange={(next) => {
            setTyped(next);
            setResult({});
          }} />
          <div aria-live="polite" className="min-h-14 flex-1 basis-64 text-lg leading-snug">
            <Estimate order={order} quote={quote} stock={stock} />
          </div>
        </div>
        {stock.captionsHidden || !aiOn ? (
          <p role="alert" className="mt-1 mb-2 min-h-6 text-lg leading-6 text-red-ink">
            {result.error}
          </p>
        ) : (
          <SketchField
            label={side === "back" ? "Why? (optional)" : "Why are you out? (optional)"}
            name="caption"
            autoComplete="off"
            maxLength={CAPTION_MAX}
            placeholder="Everyone in the exchange sees this"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            error={result.error}
            hint={own ? "You can't back yourself any more, but you can back out of the shares you have." : undefined}
          />
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <ActionButton type="submit" size="lg" seed="trade-go" disabled={pending || !ready}>
            <span>
              {side === "back" ? "Back" : "Back out of"} {ticker}
            </span>
          </ActionButton>
          <p role="status" className="flex-1 basis-56 text-lg leading-snug text-green">
            {result.notice}
          </p>
        </div>
        {result.filled && <Receipt filled={result.filled} ticker={stock.ticker} />}
      </form>
    </Sketch>
  );
}

/** The estimate, from the pool as it is now: what you'd pay or get, and what the order does to the price. */
function Estimate({ order: { side, shares }, quote, stock }: { order: Order; quote: Quote | null; stock: Stock }) {
  if (shares < 1) return <p>Pick how many shares.</p>;
  if (!quote) return <p>Working out the price…</p>;
  if (shares > quote.max || quote.chips === null) {
    if (side === "out") return <p>You have {sharesText(quote.max)}.</p>;
    if (shares > quote.max) return <p>{quote.max ? `You can afford ${sharesText(quote.max)}.` : "You're out of chips. Back out of someone to get some back."}</p>;
    return <p>That&apos;s more than the market can fill at once. Try fewer shares.</p>;
  }
  const back = side === "back";
  const rows: [string, string, string?][] = [
    ["Price now", money(quote.priceBefore)],
    ["Average per share", money(quote.avgPrice ?? 0)],
    ["Price impact", pct(quote.impact ?? 0), (quote.impact ?? 0) >= 0 ? "text-green" : "text-red-ink"],
    [`$${stock.ticker} after`, money(quote.priceAfter ?? quote.priceBefore)],
    [`Fee (${priceRules.tradeFee * 100}%)`, exact(quote.fee ?? 0)],
  ];
  return (
    <div>
      <p className="text-base leading-tight">Estimate, before you confirm. The price is worked out again when your order fills.</p>
      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 leading-snug">
        {rows.map(([label, value, tone]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className={`text-right font-mono ${tone ?? ""}`}>{value}</dd>
          </div>
        ))}
        <dt className="font-bold">{back ? "You pay about" : "You get about"}</dt>
        <dd className="text-right font-mono font-bold">{exact(quote.chips)}</dd>
        <dt className="text-base">{back ? "Your chips" : "Your shares"}</dt>
        <dd className="text-right font-mono text-base">{back ? exact(quote.cash) : quote.held.toLocaleString("en-US")}</dd>
      </dl>
    </div>
  );
}

/** What the order really did, from the database. Says so when it filled differently from the estimate. */
function Receipt({ filled: f, ticker }: { filled: Filled & { side: Order["side"]; shown: number }; ticker: string }) {
  const back = f.side === "back";
  const off = Math.round((f.chips - f.shown) * 100) / 100;
  return (
    <div className="mt-3 border-t border-ink/15 pt-3 text-lg leading-snug">
      <p>
        Filled: {back ? "backed" : "backed out of"} <span className="font-mono font-bold">${ticker}</span> with {sharesText(f.traded)} at an average of{" "}
        <span className="font-mono">{money(f.avgPrice)}</span>. {back ? "You paid" : "You got"} <span className="font-mono font-bold">{exact(f.chips)}</span> chips,{" "}
        fee <span className="font-mono">{exact(f.fee)}</span> included. The price went from <span className="font-mono">{money(f.priceBefore)}</span> to{" "}
        <span className="font-mono">{money(f.priceAfter)}</span> (<span className="font-mono">{pct(f.impact)}</span>).
        {f.realized !== null && (
          <>
            {" "}
            On these shares you {f.realized >= 0 ? "made" : "lost"} <span className={`font-mono font-bold ${f.realized >= 0 ? "text-green" : "text-red-ink"}`}>{exact(Math.abs(f.realized))}</span>.
          </>
        )}
      </p>
      {off !== 0 && (
        <p className="mt-1">
          The price moved a little before it filled, so that&apos;s <span className="font-mono">{exact(Math.abs(off))}</span> {off > 0 ? "more" : "less"} than the estimate of{" "}
          <span className="font-mono">{exact(f.shown)}</span>.
        </p>
      )}
    </div>
  );
}

function Shares({ typed, max, onChange }: { typed: string; max: number | null; onChange: (typed: string) => void }) {
  const shares = Number(typed) || 0;
  const round = "size-11 cursor-pointer rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="One share fewer" disabled={shares <= 1} onClick={() => onChange(String(shares - 1))} className={round}>
        <Sketch as="span" shape="circle" seed="fewer" fill="#FFFFFF" className="flex size-11 items-center justify-center text-2xl leading-none">
          −
        </Sketch>
      </button>
      <Sketch seed="shares" fill="#FFFFFF" className="rounded-md outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ink">
        <input
          aria-label="Shares"
          inputMode="numeric"
          autoComplete="off"
          value={typed}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 5))}
          className="w-20 bg-transparent py-2 text-center font-mono text-2xl font-bold outline-none"
        />
      </Sketch>
      <button type="button" aria-label="One share more" disabled={max !== null && shares >= max} onClick={() => onChange(String(shares + 1))} className={round}>
        <Sketch as="span" shape="circle" seed="more" fill="#FFFFFF" className="flex size-11 items-center justify-center text-2xl leading-none">
          +
        </Sketch>
      </button>
      <button
        type="button"
        disabled={!max}
        onClick={() => onChange(String(max))}
        className="min-h-11 cursor-pointer rounded px-2 text-lg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-40"
      >
        Max
      </button>
    </div>
  );
}

/** Asks the server what an order would cost shortly after it stops changing. Late answers for an older order are ignored. */
function useQuote({ exchange, person, side, shares }: Order, price: number): Quote | null {
  const asked = `${exchange} ${person} ${side} ${shares} ${price.toFixed(4)}`;
  const [answer, setAnswer] = useState<{ asked: string; quote: Quote | null } | null>(null);
  useEffect(() => {
    if (shares < 1) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const quote = await getQuote({ exchange, person, side, shares }).catch(() => null);
      if (!stale) setAnswer({ asked, quote });
    }, QUOTE_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [asked, exchange, person, side, shares]);
  return answer?.asked === asked ? answer.quote : null;
}
