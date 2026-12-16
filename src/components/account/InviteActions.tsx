"use client";
import { useState, useTransition } from "react";
import { joinExchange, keepInvite } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import type { Viewer } from "@/lib/routes";
import { FormMessage, textLink } from "./AuthCard";

type Props = { code: string; viewer: Viewer; /** The signed-in person's ticker. */ ticker: string | null; joined: boolean };

/** The button that accepts an invite. Anyone without an account makes one first, then comes back here. */
export function InviteActions({ code, viewer, ticker, joined }: Props) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (viewer !== "ready") {
    return (
      <div className="flex flex-col items-center gap-4">
        <ActionButton size="lg" seed="invite-claim" disabled={pending} onClick={() => start(() => keepInvite(code, viewer === "needs-ticker" ? "/welcome" : "/signup"))}>
          Claim your ticker →
        </ActionButton>
        {viewer === "signed-out" && (
          <p className="text-lg">
            Have one already?{" "}
            <button type="button" disabled={pending} onClick={() => start(() => keepInvite(code, "/login"))} className={`cursor-pointer ${textLink}`}>
              Log in
            </button>
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4">
      {!joined && (
        <p className="text-center text-lg leading-snug">
          Joining lists <span className="font-mono font-bold">${ticker}</span> here, so your friends can back you. You can take yourself off any time.
        </p>
      )}
      <FormMessage error={error} />
      <ActionButton size="lg" seed="invite-join" disabled={pending} onClick={() => start(async () => setError((await joinExchange(code)).error))}>
        {joined ? "Open the exchange →" : pending ? "Joining…" : "Join the exchange →"}
      </ActionButton>
    </div>
  );
}
