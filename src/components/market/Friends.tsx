"use client";
import { useState, useTransition, type ReactNode } from "react";
import { answerFriend, answerInvite, askFriend, inviteFriend, removeFriend } from "@/app/(market)/actions";
import type { FormState } from "@/app/(account)/actions";
import { textLink } from "@/components/account/AuthCard";
import { ActionButton } from "@/components/sketch/SketchButton";
import { ago, friendState, peopleIn, type Person, type Social } from "@/lib/market";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";

/** Runs something about friends, and keeps what went wrong. */
function useFriendAction() {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return { error, pending, run: (action: () => Promise<FormState>) => start(async () => setError((await action()).error)) };
}

const Problem = ({ children }: { children?: string }) => (
  <span role="status" className="text-base leading-tight text-red-ink empty:hidden">
    {children}
  </span>
);

function TextButton({ children, ...rest }: { children: ReactNode; disabled?: boolean; onClick: () => void; "aria-label"?: string }) {
  return (
    <button type="button" className={`cursor-pointer text-lg whitespace-nowrap disabled:opacity-60 ${textLink}`} {...rest}>
      {children}
    </button>
  );
}

/** Asks someone to be friends, or says where that stands. */
export function AddFriend({ person }: { person: Person }) {
  const { social } = useMarket();
  const { error, pending, run } = useFriendAction();
  const state = friendState(social, person.id);
  if (state === "friends" || state === "asked") return <span className="text-lg whitespace-nowrap">{state === "friends" ? "Friends" : "Asked"}</span>;

  // Adding someone who already asked you is the same as saying yes.
  const accepting = state === "asks you";
  return (
    <span className="inline-flex flex-col items-start">
      <ActionButton
        size="fit"
        seed={`add-${person.ticker}`}
        className="text-lg leading-none"
        disabled={pending}
        onClick={() => run(() => askFriend(person.id))}
        aria-label={`${accepting ? "Accept" : "Add"} ${person.name} as a friend`}
      >
        {pending ? "Adding…" : accepting ? "Accept" : "Add friend"}
      </ActionButton>
      <Problem>{error}</Problem>
    </span>
  );
}

/** Invites a friend to the exchange on screen. */
export function InviteFriend({ person }: { person: Person }) {
  const { social, exchange } = useMarket();
  const { error, pending, run } = useFriendAction();
  if (social.invited.some((i) => i.exchange === exchange.id && i.person === person.id)) return <span className="text-lg">Invited</span>;
  return (
    <span className="inline-flex flex-col items-end">
      <TextButton disabled={pending} onClick={() => run(() => inviteFriend(exchange.id, person.id))} aria-label={`Invite ${person.name} to ${exchange.name}`}>
        {pending ? "Inviting…" : "Invite"}
      </TextButton>
      <Problem>{error}</Problem>
    </span>
  );
}

/** Friend requests and exchange invites, with buttons to answer them. */
export function Requests({ social }: { social: Social }) {
  if (social.asks.length + social.invites.length === 0) return null;
  return (
    <ul className="divide-y divide-ink/15 text-left">
      {social.invites.map((i) => (
        <Request key={i.exchange} from={i.from} yes="Join" answer={(yes) => answerInvite(i.exchange, yes)} minutesAgo={i.minutesAgo}>
          invited you to {i.name}, with {i.people} {i.people === 1 ? "person" : "people"} in it.
        </Request>
      ))}
      {social.asks.map((a) => (
        <Request key={a.id} from={a} yes="Accept" answer={(yes) => answerFriend(a.id, yes)} minutesAgo={a.minutesAgo}>
          wants to be friends.
        </Request>
      ))}
    </ul>
  );
}

type RequestProps = { from: Person; yes: string; answer: (yes: boolean) => Promise<FormState>; minutesAgo: number; children: ReactNode };

function Request({ from, yes, answer, minutesAgo, children }: RequestProps) {
  const { error, pending, run } = useFriendAction();
  return (
    <li className="flex gap-3 px-2 py-3">
      <Face person={from} size={44} />
      <div className="min-w-0 flex-1">
        <p className="text-lg leading-snug wrap-break-word">
          {from.name} <span className="font-mono text-sm font-bold">${from.ticker}</span> {children} <span className="whitespace-nowrap">{ago(minutesAgo)}</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ActionButton seed={`yes-${from.ticker}`} disabled={pending} onClick={() => run(() => answer(true))} aria-label={`${yes}: ${from.name}`}>
            {yes}
          </ActionButton>
          <TextButton disabled={pending} onClick={() => run(() => answer(false))} aria-label={`No thanks: ${from.name}`}>
            No thanks
          </TextButton>
        </div>
        <Problem>{error}</Problem>
      </div>
    </li>
  );
}

/** Your friends, on your own profile. */
export function FriendsList() {
  const { social } = useMarket();
  return (
    <section className="mt-12">
      <h2 className="text-3xl">
        Friends <span className="font-mono text-xl">{social.friends.length}</span>
      </h2>
      <p className="text-lg">{social.friends.length ? "Only you can see this list." : "Nobody yet. Search someone's ticker, or add people from your exchange's leaderboard."}</p>
      <Requests social={social} />
      <ul className="mt-3 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {social.friends.map((person) => (
          <FriendRow key={person.id} person={person} />
        ))}
      </ul>
    </section>
  );
}

function FriendRow({ person }: { person: Person }) {
  const { exchanges, exchange, me, view } = useMarket();
  const { error, pending, run } = useFriendAction();
  const [asking, setAsking] = useState(false);
  const shared = peopleIn(exchanges, me).find((p) => p.person.id === person.id)?.exchanges ?? [];
  const who = (
    <>
      <Face person={person} size={56} />
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-xl underline-offset-4 group-hover:underline">{person.name}</span>
          <span className="font-mono text-sm font-bold">${person.ticker}</span>
        </span>
        <span className="block truncate pb-1 -mb-1 text-base leading-tight">{shared.length ? shared.map((e) => e.name).join(", ") : "Not in your exchanges"}</span>
      </span>
    </>
  );
  return (
    <li className="border-b border-ink/15 py-3">
      <div className="flex items-center gap-3">
        {shared.length ? (
          <button
            type="button"
            onClick={() => view(person.id, shared.some((e) => e.id === exchange.id) ? exchange.id : shared[0].id)}
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded text-left focus-visible:outline-2 focus-visible:outline-ink"
          >
            {who}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{who}</div>
        )}
        {!asking && (
          <TextButton onClick={() => setAsking(true)} aria-label={`Remove ${person.name}`}>
            Remove
          </TextButton>
        )}
      </div>
      {asking && (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-lg">
          Remove {person.name}?
          <TextButton disabled={pending} onClick={() => run(() => removeFriend(person.id))}>
            Yes, remove
          </TextButton>
          <TextButton disabled={pending} onClick={() => setAsking(false)}>
            Keep
          </TextButton>
        </p>
      )}
      <Problem>{error}</Problem>
    </li>
  );
}
