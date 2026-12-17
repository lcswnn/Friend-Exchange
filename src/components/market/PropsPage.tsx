"use client";
import { useState, useTransition } from "react";
import { placePicks } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { chips } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { betSizes, chanceOf, hourText, movePreview, odds, payout, recordText, slotNames, timeLeft, type PropDay, type PropQuestion } from "@/lib/props";
import { theme } from "@/lib/theme";
import { Change } from "./Change";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";

const OPENS = `${hourText(priceRules.propsOpenHour)} Eastern`;

/** The day's questions, your bets on them, how the last ones went, and who's been getting them right. */
export function PropsPage() {
  const { exchange } = useMarket();
  const today = exchange.props.find((d) => d.today);
  const earlier = exchange.props.filter((d) => !d.today && d.questions.length > 0);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-4xl leading-tight">Today&apos;s props</h1>
        <ExchangePicker />
      </div>
      <p className="mb-6 text-xl leading-snug">Bet on the day&apos;s questions. Right picks win you chips, and how you do moves your own stock.</p>
      {!today ? (
        <p className="text-xl">The next questions go up at {OPENS}.</p>
      ) : today.questions.length === 0 ? (
        <p className="text-xl">{today.locksIn === null ? "No props today. Back tomorrow." : "Today's questions are on their way. Check back in a few minutes."}</p>
      ) : today.locksIn === null ? (
        <Results day={today} />
      ) : (
        <Bets key={`${exchange.id} ${today.day}`} day={today} locksIn={today.locksIn} />
      )}
      {earlier.map((day) => (
        <section key={day.day} className="mt-12">
          <h2 className="mb-2 text-3xl">{new Date(`${day.day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}&apos;s props</h2>
          <Results day={day} />
        </section>
      ))}
      <Records />
    </div>
  );
}

/** Pick sides, pick how many chips, place the bets. Everything can be changed until picks lock. */
function Bets({ day, locksIn }: { day: PropDay; locksIn: number }) {
  const { exchange, mine } = useMarket();
  const placed = day.questions.filter((q) => q.mine !== null);
  const [sides, setSides] = useState<Record<number, boolean>>(() => Object.fromEntries(placed.map((q) => [q.id, q.mine!])));
  const [stake, setStake] = useState(day.slip?.stake ?? 50);
  const [result, setResult] = useState<{ error?: string; notice?: string }>({});
  const [pending, start] = useTransition();

  const picked = day.questions.filter((q) => sides[q.id] !== undefined);
  const chances = picked.map((q) => chanceOf(q, sides[q.id]));
  const cost = picked.length * stake;
  // Chips already bet come back when bets change.
  const canSpend = exchange.chips + placed.length * (day.slip?.stake ?? 0);
  const changed = stake !== (day.slip?.stake ?? stake) || day.questions.some((q) => (sides[q.id] ?? null) !== q.mine);
  const { hit, miss } = movePreview(chances, stake);
  const moves = mine.listed && !mine.frozen;

  const send = (questions: PropQuestion[], notice: string) =>
    start(async () => {
      const done = await placePicks({ exchange: exchange.id, day: day.day, picks: questions.map((q) => ({ prop: q.id, yes: sides[q.id] })), stake });
      if (!done.error && questions.length === 0) setSides({});
      setResult(done.error ? { error: done.error } : { notice });
    });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send(picked, "Your bets are in. Friends can't see them until picks lock.");
      }}
    >
      <ul className="divide-y divide-ink/15 border-y border-ink/15">
        {day.questions.map((q) => (
          <li key={q.id} className="py-5">
            <p id={`prop-${q.id}`} className="text-2xl leading-snug wrap-break-word">
              {q.question}
            </p>
            <p className="mt-1 text-lg">
              {slotNames[q.slot]}. Decided by {q.source}.
            </p>
            <div role="group" aria-labelledby={`prop-${q.id}`} className="mt-3 flex flex-wrap gap-4">
              {[true, false].map((yes) => {
                const on = sides[q.id] === yes;
                return (
                  <ActionButton
                    key={String(yes)}
                    variant={on ? "primary" : "ghost"}
                    seed={`prop-${q.slot}-${yes}`}
                    aria-pressed={on}
                    onClick={() => {
                      setSides(({ [q.id]: now, ...rest }) => (now === yes ? rest : { ...rest, [q.id]: yes }));
                      setResult({});
                    }}
                  >
                    {yes ? "Yes" : "No"}
                    <span className="font-mono text-base">
                      <span className="sr-only">pays </span>
                      {odds(chanceOf(q, yes)).toFixed(1)}x
                    </span>
                  </ActionButton>
                );
              })}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <span id="stake" className="text-xl">
          Chips on each pick
        </span>
        <div role="group" aria-labelledby="stake" className="flex flex-wrap gap-3">
          {betSizes.map((size) => (
            <ActionButton
              key={size}
              variant={stake === size ? "primary" : "ghost"}
              seed={`stake-${size}`}
              aria-pressed={stake === size}
              onClick={() => {
                setStake(size);
                setResult({});
              }}
            >
              <span className="font-mono font-bold">{size}</span>
            </ActionButton>
          ))}
        </div>
      </div>

      <p aria-live="polite" className="mt-4 min-h-14 text-lg leading-snug">
        {picked.length === 0 ? (
          "Pick yes or no on as many as you like. Skip a day and nothing happens to your stock."
        ) : (
          <>
            {picked.length === 1 ? "1 pick" : `${picked.length} picks`} for <span className="font-mono font-bold">{chips(cost)}</span> of your <span className="font-mono">{chips(canSpend)}</span> chips.{" "}
            {picked.length === 1 ? "Get it right and you" : "Get them all right and you"} win back{" "}
            <span className="font-mono font-bold">{chips(chances.reduce((sum, c) => sum + payout(stake, c), 0))}</span>
            {moves ? (
              <>
                , and your stock goes <Change pct={hit} className="text-base" />. {picked.length === 1 ? "Miss" : "Miss them all"} and it goes <Change pct={miss} className="text-base" />.
              </>
            ) : (
              <>. Your stock won&apos;t move while it&apos;s {mine.listed ? "frozen" : "off the exchange"}.</>
            )}
          </>
        )}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        <ActionButton type="submit" size="lg" seed="place-bets" disabled={pending || picked.length === 0 || !changed || cost > canSpend}>
          {placed.length ? "Change my bets" : "Place my bets"}
        </ActionButton>
        {placed.length > 0 && (
          <ActionButton variant="ghost" seed="undo-bets" disabled={pending} onClick={() => send([], "Your bets are off, and your chips are back.")}>
            Take them back
          </ActionButton>
        )}
        <p className="text-lg">
          Picks lock in <span className="whitespace-nowrap">{timeLeft(locksIn)}</span>
        </p>
      </div>
      <p role={result.error ? "alert" : "status"} className={`mt-3 min-h-6 text-lg leading-6 ${result.error ? "text-red-ink" : "text-green"}`}>
        {result.error ?? result.notice ?? (picked.length > 0 && cost > canSpend ? "You don't have enough chips for that." : "")}
      </p>
    </form>
  );
}

/** A day whose picks have locked: who said what, and how it turned out. */
function Results({ day }: { day: PropDay }) {
  const { slip } = day;
  const waiting = day.questions.some((q) => q.result === null);
  return (
    <>
      <p className="mb-3 text-lg leading-snug">
        {slip?.settled ? (
          slip.legs ? (
            <>
              You went {slip.hits} for {slip.legs} and got <span className="font-mono font-bold">{chips(slip.paid ?? 0)}</span> chips back.
              {slip.movePct !== null && Math.abs(slip.movePct) >= 0.05 && (
                <>
                  {" "}
                  Your stock moved <Change pct={slip.movePct} className="text-base" />.
                </>
              )}
            </>
          ) : (
            "These were called off, so you got your chips back."
          )
        ) : waiting ? (
          <>Picks are locked. Results usually land by the next morning{slip ? ", and then your bets pay out" : ""}.</>
        ) : slip ? (
          "All the results are in. Your bets are paying out now."
        ) : (
          "You sat this one out."
        )}
      </p>
      <ul className="divide-y divide-ink/15 border-y border-ink/15">
        {day.questions.map((q) => (
          <li key={q.id} className="py-4">
            <p className="text-xl leading-snug wrap-break-word">{q.question}</p>
            <p className="mt-1 text-lg">
              {q.result === null ? `Waiting on ${q.source}.` : q.result === "void" ? "Called off. Bets on it came back." : <>The answer was {q.result}.</>}
              {q.mine !== null && (q.result === "yes" || q.result === "no") && (
                <span className={(q.result === "yes") === q.mine ? "text-green" : "text-red-ink"}> You got it {(q.result === "yes") === q.mine ? "right" : "wrong"}.</span>
              )}
            </p>
            <div className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              <Side question={q} yes />
              <Side question={q} yes={false} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Side({ question, yes }: { question: PropQuestion; yes: boolean }) {
  const { exchange, me, view } = useMarket();
  const people = question.picks.filter((p) => p.yes === yes).flatMap((p) => exchange.members.find((s) => s.id === p.id) ?? []);
  const won = question.result === (yes ? "yes" : "no");
  return (
    <div className="flex items-center gap-3">
      <span className="relative isolate w-12 shrink-0 px-2 text-center text-xl">
        {won && <Sketch as="span" aria-hidden shape="highlight" seed={`side-${question.id}-${yes}`} fill={theme.green} roughness={2} className="absolute inset-0 -z-10" />}
        {yes ? "Yes" : "No"}
      </span>
      {people.length === 0 ? (
        <span className="text-lg">Nobody</span>
      ) : (
        <ul className="flex flex-wrap gap-1">
          {people.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => view(s.id)} aria-label={s.id === me ? "You" : s.name} title={s.id === me ? "You" : s.name} className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-ink">
                <Face person={s} size={40} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Who's been getting them right, best week first. */
function Records() {
  const { exchange, me, view } = useMarket();
  const rate = (hits: number, of: number) => (of ? hits / of : -1);
  const people = exchange.members
    .filter((s) => s.record.total > 0)
    .sort((a, b) => rate(b.record.weekHits, b.record.week) - rate(a.record.weekHits, a.record.week) || b.record.weekHits - a.record.weekHits || rate(b.record.hits, b.record.total) - rate(a.record.hits, a.record.total));
  if (people.length === 0) return null;
  return (
    <section className="mt-12">
      <h2 className="text-3xl">Who&apos;s on a roll</h2>
      <ul className="mt-2 divide-y divide-ink/15">
        {people.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => view(s.id)} className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-2 focus-visible:outline-ink">
              <Face person={s} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate pb-1 -mb-1 text-xl leading-tight underline-offset-4 group-hover:underline">
                  {s.name}
                  {s.id === me && " (you)"}
                </span>
                <span className="font-mono text-sm font-bold">${s.ticker}</span>
              </span>
              <span className="text-right text-lg leading-snug">{recordText(s.record)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
