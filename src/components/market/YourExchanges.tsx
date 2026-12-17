"use client";
import { useState, useTransition, type FormEvent } from "react";
import { deleteExchange, renameExchange } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { cleanTicker } from "@/lib/account-rules";
import { EXCHANGE_NAME_MAX } from "@/lib/exchange-rules";
import type { Exchange } from "@/lib/market";
import { useMarket } from "./MarketProvider";

/** The exchanges you made, which only you can rename or delete. */
export function YourExchanges() {
  const { exchanges } = useMarket();
  const owned = exchanges.filter((e) => e.owned);
  if (owned.length === 0) return null;
  return (
    <section className="mt-12">
      <h2 className="text-3xl">Exchanges you own</h2>
      <p className="text-lg leading-snug">You made {owned.length === 1 ? "this one" : "these"}, so only you can rename or delete {owned.length === 1 ? "it" : "them"}.</p>
      <ul className="mt-2 divide-y divide-ink/15">
        {owned.map((e) => (
          <OwnedExchange key={e.id} exchange={e} />
        ))}
      </ul>
    </section>
  );
}

function OwnedExchange({ exchange }: { exchange: Exchange }) {
  const { exchange: showing, mine } = useMarket();
  const [open, setOpen] = useState<"none" | "renaming" | "deleting">("none");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const people = exchange.members.length;

  function show(next: typeof open) {
    setOpen(next);
    setTyped(next === "renaming" ? exchange.name : "");
    setError(undefined);
  }

  const save = (event: FormEvent, change: () => Promise<{ error?: string }>) => {
    event.preventDefault();
    start(async () => {
      const done = await change();
      if (done.error) setError(done.error);
      else show("none");
    });
  };

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-xl leading-tight wrap-break-word">{exchange.name}</h3>
          <p className="text-lg leading-snug">
            {people === 1 ? "Just you" : `${people} people`}
            {exchange.id === showing.id && ", on screen now"}
          </p>
        </div>
        {open === "none" && (
          <div className="flex flex-wrap gap-3">
            <ActionButton variant="ghost" seed={`rename-${exchange.id}`} aria-label={`Rename ${exchange.name}`} onClick={() => show("renaming")}>
              Rename
            </ActionButton>
            <ActionButton variant="ghost" seed={`delete-${exchange.id}`} aria-label={`Delete ${exchange.name}`} onClick={() => show("deleting")}>
              Delete
            </ActionButton>
          </div>
        )}
      </div>
      {open === "renaming" && (
        <form noValidate className="mt-3" onSubmit={(event) => save(event, () => renameExchange(exchange.id, typed))}>
          <SketchField
            label="New name"
            name="exchange-name"
            autoFocus
            autoComplete="off"
            maxLength={EXCHANGE_NAME_MAX}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(undefined);
            }}
            error={error}
          />
          <div className="mt-2 flex flex-wrap gap-4">
            <ActionButton type="submit" seed="rename-yes" disabled={pending || !typed.trim() || typed.trim() === exchange.name}>
              {pending ? "Saving…" : "Save name"}
            </ActionButton>
            <ActionButton variant="ghost" seed="rename-no" disabled={pending} onClick={() => show("none")}>
              Cancel
            </ActionButton>
          </div>
        </form>
      )}
      {open === "deleting" && (
        <form
          noValidate
          className="mt-3"
          onSubmit={(event) =>
            save(event, async () => (typed === mine.ticker ? deleteExchange(exchange.id, typed) : { error: `Type $${mine.ticker} to delete it.` }))
          }
        >
          <p className="mb-4 text-lg leading-snug">
            {people === 1 ? "This deletes" : people === 2 ? "This deletes it for you and the 1 other person in it, along with" : `This deletes it for you and the ${people - 1} other people in it, along with`} every chip, share, trade, post, pick, and past season. There&apos;s no undo.
          </p>
          <SketchField
            label={`Type $${mine.ticker} to confirm`}
            name="exchange-delete"
            prefix="$"
            mono
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => {
              setTyped(cleanTicker(e.target.value));
              setError(undefined);
            }}
            error={error}
          />
          <div className="mt-2 flex flex-wrap gap-4">
            <ActionButton type="submit" seed="delete-yes" disabled={pending}>
              {pending ? "Deleting…" : "Delete it for good"}
            </ActionButton>
            <ActionButton variant="ghost" seed="delete-no" disabled={pending} onClick={() => show("none")}>
              Keep it
            </ActionButton>
          </div>
        </form>
      )}
    </li>
  );
}
