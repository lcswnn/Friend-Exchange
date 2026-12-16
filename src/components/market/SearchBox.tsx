"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { findPeople } from "@/app/(market)/actions";
import { Sketch } from "@/components/sketch/Sketch";
import { friendState, searchMarket, type Person } from "@/lib/market";
import { theme } from "@/lib/theme";
import { Face } from "./Face";
import { AddFriend, InviteFriend } from "./Friends";
import { useMarket } from "./MarketProvider";
import { useLeave } from "./useLeave";

/** Finds people you know by name, anyone on Mutuals by ticker, and exchanges you're in. */
export function SearchBox() {
  const { exchanges, exchange, social, me, view, openExchange } = useMarket();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Someone who isn't in your exchanges, so there's no stock to open.
  const [picked, setPicked] = useState<Person | null>(null);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useLeave(root, open, () => setOpen(false));

  const everyone = useEveryone(query);
  const found = searchMarket(exchanges, social.friends, me, query);
  const known = found.people.slice(0, 6);
  const others = (everyone ?? []).filter((p) => !found.people.some((f) => f.person.id === p.id)).map((person) => ({ person, exchanges: [] }));
  const people = [...known, ...others].map(({ person, exchanges: shared }) => {
    if (shared.length === 0) {
      return {
        key: person.id,
        face: person,
        name: person.name,
        detail: `$${person.ticker}`,
        elsewhere: friendState(social, person.id) === "friends" ? "friend" : "on Mutuals",
        pick: () => setPicked(person),
      };
    }
    const here = shared.some((e) => e.id === exchange.id);
    return {
      key: person.id,
      face: person,
      name: person.name,
      detail: `$${person.ticker}`,
      elsewhere: here ? null : `in ${shared[0].name}`,
      pick: () => view(person.id, here ? exchange.id : shared[0].id),
    };
  });
  const places = found.exchanges.map((e) => ({
    key: e.id,
    face: null,
    name: e.name,
    detail: `${e.members.length} people`,
    elsewhere: e.id === exchange.id ? "you're here" : null,
    pick: () => openExchange(e.id),
  }));
  const options = [...people, ...places];
  const showing = open && query.trim() !== "";

  function choose(i: number) {
    if (!options[i]) return;
    options[i].pick();
    // They open right here, with a button to add them.
    if (people[i] && !exchanges.some((e) => e.members.some((m) => m.id === people[i].key))) return;
    setQuery("");
    setOpen(false);
    // Puts the phone keyboard away so the page behind it shows.
    input.current?.blur();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      if (showing) e.preventDefault();
      setPicked(null);
      setOpen(false);
    } else if (showing && !picked && options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (showing && !picked && e.key === "Enter") {
      e.preventDefault();
      choose(active);
    }
  }

  const row = (option: (typeof options)[number], i: number) => (
    <li
      key={option.key}
      id={`${id}-${i}`}
      role="option"
      aria-selected={i === active}
      onPointerMove={() => setActive(i)}
      onClick={() => choose(i)}
      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded px-2 py-1 ${i === active ? "bg-green/50" : ""}`}
    >
      {option.face && <Face person={option.face} size={40} />}
      <span className="min-w-0 truncate text-xl">{option.name}</span>
      <span className="font-mono text-sm font-bold">{option.detail}</span>
      {option.elsewhere && <span className="ml-auto shrink-0 text-base">{option.elsewhere}</span>}
    </li>
  );

  return (
    <div ref={root} className="relative min-w-0 flex-1">
      <Sketch
        shape="pill"
        seed="search"
        roughness={0.9}
        fill="#FFFFFF"
        className="flex items-center rounded-full outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ink"
      >
        <svg aria-hidden width="22" height="22" viewBox="0 0 22 22" className="ml-4 shrink-0" fill="none" stroke={theme.ink} strokeWidth="2" strokeLinecap="round">
          <path d="M14.2 8.6c.2 3.2-2.4 5.7-5.5 5.6-3.3-.1-5.6-2.6-5.4-5.7C3.500 5.300 5.900 3 9 3.100c2.900.1 5 2.400 5.200 5.500Z M13.200 13.100c1.700 1.600 3.300 3.300 5.300 5.500" />
        </svg>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Search people and exchanges"
          aria-expanded={showing}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showing && !picked && options.length ? `${id}-${active}` : undefined}
          placeholder="Name or $TICKER"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setPicked(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent py-2 pr-4 pl-2 text-xl text-ellipsis outline-none placeholder:text-ink/60"
        />
      </Sketch>
      {showing && (
        <div className="absolute inset-x-0 top-full z-50 mt-2">
          <Sketch seed="search-results" fill={theme.paper} className="p-3">
            {picked ? (
              <PersonCard person={picked} />
            ) : options.length === 0 ? (
              <p role="status" className="px-2 py-1 text-lg wrap-break-word">
                {everyone === null ? "Looking…" : `Nobody found for “${query.trim()}”. To find someone outside your exchanges, type their ticker, like $JAKE.`}
              </p>
            ) : (
              <ul id={`${id}-list`} role="listbox" aria-label="Search results">
                {options.map(row)}
              </ul>
            )}
          </Sketch>
        </div>
      )}
    </div>
  );
}

/** Someone outside your exchanges. Their stock lives in exchanges you can't see, so this is all there is to show. */
function PersonCard({ person }: { person: Person }) {
  const { social, exchange } = useMarket();
  const friends = friendState(social, person.id) === "friends";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-2 py-1">
      <Face person={person} size={64} />
      <div className="min-w-0 flex-1">
        <p className="truncate pb-1 text-2xl leading-tight">{person.name}</p>
        <p className="font-mono font-bold">${person.ticker}</p>
      </div>
      <AddFriend person={person} />
      {friends && (
        <div className="flex w-full flex-wrap items-center justify-between gap-x-4 text-lg">
          <span className="min-w-0 wrap-break-word">Not in {exchange.name}.</span>
          <InviteFriend person={person} />
        </div>
      )}
    </div>
  );
}

/** Anyone on Mutuals whose ticker starts with what's typed, asked for once typing pauses. Null while we wait. */
function useEveryone(query: string): Person[] | null {
  const ticker = query.trim().replace(/^\$/, "").toUpperCase();
  const [answer, setAnswer] = useState<{ ticker: string; people: Person[] }>({ ticker: "", people: [] });
  const asking = /^[A-Z]{2,5}$/.test(ticker);
  useEffect(() => {
    if (!asking) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const people = await findPeople(ticker).catch(() => []);
      if (!stale) setAnswer({ ticker, people });
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [ticker, asking]);
  if (!asking) return [];
  return answer.ticker === ticker ? answer.people : null;
}
