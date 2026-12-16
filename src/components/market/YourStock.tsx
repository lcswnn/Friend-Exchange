"use client";
import { useState, useTransition, type ReactNode } from "react";
import { setBlocked, setCaptionsHidden, setFrozen, setListed } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";

/** Where the bell sends people who need these controls. */
export const YOUR_STOCK = "your-stock";

/** What you decide about your own stock: freezing it, what people write on it, who can trade it, and being listed at all. */
export function YourStock() {
  const { exchange, mine } = useMarket();
  const [open, setOpen] = useState<"none" | "blocking" | "leaving">("none");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const ticker = <span className="font-mono font-bold">${mine.ticker}</span>;

  const run = (change: () => Promise<{ error?: string }>) =>
    start(async () => {
      const done = await change();
      setError(done.error);
      if (!done.error) setOpen((now) => (now === "leaving" ? "none" : now));
    });

  return (
    <section id={YOUR_STOCK} className="mt-12 scroll-mt-6">
      <h2 className="text-3xl">Your stock</h2>
      {error && <p role="alert" className="mt-2 text-lg text-red-ink">{error}</p>}
      <ul className="mt-2 divide-y divide-ink/15">
        {mine.listed && (
          <>
            <Row
              title={mine.frozen ? "Your stock is frozen" : "Freeze your stock"}
              about={mine.frozen ? <>Nobody can trade {ticker} until you unfreeze it.</> : <>Stops all trading on {ticker} until you unfreeze it.</>}
            >
              <ActionButton variant={mine.frozen ? "primary" : "ghost"} seed="freeze" disabled={pending} onClick={() => run(() => setFrozen(exchange.id, !mine.frozen))}>
                {mine.frozen ? "Unfreeze" : "Freeze"}
              </ActionButton>
            </Row>
            <Row
              title={mine.captionsHidden ? "Reasons are hidden" : "Hide reasons"}
              about={mine.captionsHidden ? <>Nobody sees what people write when they trade {ticker}.</> : <>Hides what people write when they trade {ticker}. You can bring it back.</>}
            >
              <ActionButton variant="ghost" seed="reasons" disabled={pending} onClick={() => run(() => setCaptionsHidden(exchange.id, !mine.captionsHidden))}>
                {mine.captionsHidden ? "Show" : "Hide"}
              </ActionButton>
            </Row>
          </>
        )}
        {exchange.members.length > 1 && (
          <Row
            title="Block someone"
            about={<>They can&apos;t trade {ticker}, and what they wrote on it is hidden. If they&apos;re backing you, they&apos;re cashed out. We don&apos;t send them a notice.</>}
            more={open === "blocking" && <BlockList pending={pending} run={run} />}
          >
            <ActionButton variant="ghost" seed="block" aria-expanded={open === "blocking"} onClick={() => setOpen(open === "blocking" ? "none" : "blocking")}>
              {open === "blocking" ? "Done" : exchange.blocked.length ? `${exchange.blocked.length} blocked` : "Choose"}
            </ActionButton>
          </Row>
        )}
        {!mine.listed ? (
          <Row title="You're off the exchange" about={<>Nobody can trade {ticker}. You can still back your friends.</>}>
            <ActionButton seed="relist" disabled={pending} onClick={() => run(() => setListed(exchange.id, true))}>
              List me again
            </ActionButton>
          </Row>
        ) : open === "leaving" ? (
          <Row title="Take yourself off?" about="Everyone backing you gets their shares cashed out. You can list again any time.">
            <ActionButton seed="delist-yes" disabled={pending} onClick={() => run(() => setListed(exchange.id, false))}>
              Yes, take me off
            </ActionButton>
            <ActionButton variant="ghost" seed="delist-no" disabled={pending} onClick={() => setOpen("none")}>
              Stay listed
            </ActionButton>
          </Row>
        ) : (
          <Row title="Leave the market" about="Takes your stock off the exchange. You can still back your friends.">
            <ActionButton variant="ghost" seed="delist" onClick={() => setOpen("leaving")}>
              Take me off
            </ActionButton>
          </Row>
        )}
      </ul>
    </section>
  );
}

/** One setting: what it is, what it does, and its button. */
function Row({ title, about, children, more }: { title: string; about: ReactNode; children: ReactNode; more?: ReactNode }) {
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="text-xl leading-tight">{title}</h3>
          <p className="text-lg leading-snug">{about}</p>
        </div>
        <div className="flex flex-wrap gap-3">{children}</div>
      </div>
      {more}
    </li>
  );
}

function BlockList({ pending, run }: { pending: boolean; run: (change: () => Promise<{ error?: string }>) => void }) {
  const { exchange, me } = useMarket();
  return (
    <ul className="mt-3 grid gap-x-10 sm:grid-cols-2">
      {exchange.members
        .filter((s) => s.id !== me)
        .map((s) => {
          const blocked = exchange.blocked.includes(s.id);
          return (
            <li key={s.id} className="flex items-center gap-3 border-t border-ink/15 py-2">
              <Face person={s} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate pb-1 -mb-1 text-lg leading-tight">{s.name}</span>
                <span className="font-mono text-sm font-bold">${s.ticker}</span>
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => setBlocked(exchange.id, s.id, !blocked))}
                aria-label={`${blocked ? "Unblock" : "Block"} ${s.name}`}
                className="min-h-11 cursor-pointer rounded px-2 text-lg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-60"
              >
                {blocked ? "Unblock" : "Block"}
              </button>
            </li>
          );
        })}
    </ul>
  );
}
