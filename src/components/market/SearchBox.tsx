"use client";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Sketch } from "@/components/sketch/Sketch";
import { searchMarket } from "@/lib/market";
import { theme } from "@/lib/theme";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";
import { useLeave } from "./useLeave";

/** Finds people you share an exchange with, and exchanges you're in. Nobody else. */
export function SearchBox() {
  const { exchanges, exchange, me, view, openExchange } = useMarket();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useLeave(root, open, () => setOpen(false));

  const found = searchMarket(exchanges, me, query);
  const people = found.people.slice(0, 6).map(({ person, exchanges: shared }) => {
    const here = shared.some((e) => e.id === exchange.id);
    return {
      key: person.id,
      face: person,
      name: person.name,
      detail: `$${person.ticker}`,
      elsewhere: here ? null : shared[0].name,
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
    options[i]?.pick();
    setQuery("");
    setOpen(false);
    // Puts the phone keyboard away so the page behind it shows.
    input.current?.blur();
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      if (showing) e.preventDefault();
      setOpen(false);
    } else if (showing && options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (showing && e.key === "Enter") {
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
      {option.elsewhere && <span className="ml-auto shrink-0 text-base">{option.face ? `in ${option.elsewhere}` : option.elsewhere}</span>}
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
          aria-label="Search your friends and exchanges"
          aria-expanded={showing}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showing && options.length ? `${id}-${active}` : undefined}
          placeholder="Search friends and exchanges"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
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
            {options.length === 0 ? (
              <p role="status" className="px-2 py-1 text-lg wrap-break-word">
                Nobody in your exchanges matches “{query.trim()}”. You can only find people you share an exchange with.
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
