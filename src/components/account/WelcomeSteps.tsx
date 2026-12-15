"use client";
import { useEffect, useState, useTransition } from "react";
import { checkTicker, claimAccount, type FormState, type TickerStatus } from "@/app/(account)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { SketchField } from "@/components/sketch/SketchField";
import { NAME_MAX, cleanTicker, nameSchema, tickerSchema } from "@/lib/account-rules";
import { avatarFromSeed, type AvatarOptions } from "@/lib/avatar";
import { AuthCard, FormMessage, textLink } from "./AuthCard";
import { AvatarEditor } from "./AvatarEditor";

const CHECK_DELAY_MS = 350;

/** First-time setup: name and ticker, then avatar. Nothing is saved until the final button. */
export function WelcomeSteps() {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [ticker, setTicker] = useState("");
  const [rerolls, setRerolls] = useState(0);
  /** Set once they change anything; until then the avatar follows the ticker. */
  const [custom, setCustom] = useState<AvatarOptions | null>(null);
  const [refused, setRefused] = useState<FormState>({});
  const [pending, start] = useTransition();
  const status = useTickerStatus(ticker);
  const avatar = custom ?? avatarFromSeed(ticker);

  function next(event: React.FormEvent) {
    event.preventDefault();
    const badName = nameSchema.safeParse(name).error?.issues[0].message;
    const badTicker = tickerSchema.safeParse(ticker).error?.issues[0].message ?? tickerProblem(status);
    setRefused(badName || badTicker ? { fields: { name: badName, ticker: badTicker } } : {});
    if (!badName && !badTicker) setStep(2);
  }

  function claim() {
    start(async () => {
      const result = await claimAccount({ name, ticker, avatar });
      // Keep a face they've seen and accepted, even if the ticker has to change.
      setCustom(avatar);
      setRefused(result ?? {});
      if (result?.fields) setStep(1);
    });
  }

  if (step === 1) {
    return (
      <AuthCard title="Claim your ticker" seed="welcome-1" intro="This is you on every exchange you join.">
        <form onSubmit={next} noValidate className="flex flex-col gap-3">
          <SketchField
            label="Name"
            name="name"
            autoComplete="name"
            maxLength={NAME_MAX * 2}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setRefused((r) => ({ fields: { ...r.fields, name: undefined } }));
            }}
            error={refused.fields?.name}
          />
          <SketchField
            label="Ticker"
            name="ticker"
            prefix="$"
            mono
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={ticker}
            onChange={(e) => {
              setTicker(cleanTicker(e.target.value));
              setRefused((r) => ({ fields: { ...r.fields, ticker: undefined } }));
            }}
            error={refused.fields?.ticker ?? tickerProblem(status)}
            hint={tickerHint(ticker, status)}
          />
          <ActionButton type="submit" size="lg" seed="welcome-next" className="self-center">
            Next →
          </ActionButton>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Pick your face"
      seed="welcome-2"
      intro={
        <>
          {name.trim()} · <span className="font-mono font-bold">${ticker}</span>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <AvatarEditor
          avatar={avatar}
          onChange={setCustom}
          onReroll={() => {
            setRerolls(rerolls + 1);
            setCustom(avatarFromSeed(`${ticker}-${rerolls + 1}`));
          }}
        />
        <FormMessage error={refused.error} />
        <ActionButton size="lg" seed="welcome-claim" className="self-center" disabled={pending} onClick={claim}>
          {pending ? (
            "Claiming…"
          ) : (
            <span>
              Claim <span className="font-mono font-bold">${ticker}</span> →
            </span>
          )}
        </ActionButton>
        <button type="button" onClick={() => setStep(1)} disabled={pending} className={`cursor-pointer self-center text-lg ${textLink}`}>
          ← Change name or ticker
        </button>
      </div>
    </AuthCard>
  );
}

type Live = TickerStatus | "checking" | null;

/** Asks the server about a ticker shortly after typing stops. Late answers for older text are ignored. */
function useTickerStatus(ticker: string): Live {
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

function tickerProblem(status: Live): string | undefined {
  if (status === "taken") return "Taken. Try another.";
  if (status === "blocked") return "That ticker's off the exchange. Try another.";
  return undefined;
}

function tickerHint(ticker: string, status: Live) {
  if (status === "checking") return "Checking…";
  if (status === "available")
    return (
      <>
        <span className="font-mono font-bold">${ticker}</span> is yours if you want it.
      </>
    );
  return "2 to 5 letters.";
}
