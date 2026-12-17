"use client";
import { useState, useTransition, type FormEvent } from "react";
import { deleteAccount, type FormState } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { TICKER_WAIT_DAYS, cleanTicker } from "@/lib/account-rules";
import { FormMessage, textLink } from "./AuthCard";

/** Delete your account for good. Says what happens first, then asks you to type your ticker. `quiet` is for someone in no exchange: it starts as a plain link. */
export function DeleteAccount({ ticker, quiet = false }: { ticker: string; quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<FormState>({});
  const [pending, start] = useTransition();

  function close() {
    setOpen(false);
    setTyped("");
    setResult({});
  }

  function confirm(event: FormEvent) {
    event.preventDefault();
    if (typed !== ticker) return setResult({ fields: { ticker: `Type $${ticker} to delete your account.` } });
    start(async () => setResult(await deleteAccount(typed)));
  }

  if (!open) {
    return quiet ? (
      <button type="button" onClick={() => setOpen(true)} className={`cursor-pointer text-lg ${textLink}`}>
        Delete my account
      </button>
    ) : (
      <section>
        <h2 className="text-3xl">Delete your account</h2>
        <p className="mt-2 mb-4 text-xl leading-snug">Takes you off Mutuals for good, in every exchange.</p>
        <ActionButton variant="ghost" seed="delete-account" onClick={() => setOpen(true)}>
          Delete my account
        </ActionButton>
      </section>
    );
  }
  return (
    <section className={`text-left ${quiet ? "mt-6" : ""}`}>
      <h2 className="text-3xl">Delete your account?</h2>
      <ul className="mt-2 mb-5 list-disc space-y-1 pl-6 text-xl leading-snug">
        {!quiet && (
          <>
            <li>Your stock, chips, trades, picks, and gossip disappear from every exchange. An exchange with only you in it goes too.</li>
            <li>Friends backing you get their shares cashed out.</li>
          </>
        )}
        <li>
          Nobody can claim <span className="font-mono font-bold">${ticker}</span> for {TICKER_WAIT_DAYS} days, not even you.
        </li>
        <li>There&apos;s no undo.</li>
      </ul>
      <form onSubmit={confirm} noValidate>
        <SketchField
          label={`Type $${ticker} to confirm`}
          name="delete-ticker"
          prefix="$"
          mono
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={typed}
          onChange={(e) => {
            setTyped(cleanTicker(e.target.value));
            setResult({});
          }}
          error={result.fields?.ticker}
        />
        <div className="mt-4 flex flex-wrap gap-4">
          <ActionButton type="submit" seed="delete-account-yes" disabled={pending}>
            {pending ? "Deleting…" : "Delete it for good"}
          </ActionButton>
          <ActionButton variant="ghost" seed="delete-account-no" disabled={pending} onClick={close}>
            Keep my account
          </ActionButton>
        </div>
        <div className="mt-4 [&>p]:text-left">
          <FormMessage error={result.error} />
        </div>
      </form>
    </section>
  );
}
