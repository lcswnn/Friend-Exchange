"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logOut } from "@/app/(account)/actions";
import { markNoticesRead } from "@/app/(market)/actions";
import { HoverHighlight } from "@/components/sketch/HoverHighlight";
import { Logo } from "@/components/sketch/Logo";
import { Sketch } from "@/components/sketch/Sketch";
import { ago, chips, dayChange, priceOf, type Notice } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { theme } from "@/lib/theme";
import { Change } from "./Change";
import { Face } from "./Face";
import { Requests } from "./Friends";
import { useMarket } from "./MarketProvider";
import { MoneyChip } from "./MoneyPanel";
import { Popover } from "./Popover";
import { SearchBox } from "./SearchBox";
import { TickerTape } from "./TickerTape";
import { YOUR_STOCK } from "./YourStock";

const menuItem = "block w-full cursor-pointer rounded px-3 py-2 text-left text-xl hover:bg-green/50 focus-visible:outline-2 focus-visible:outline-ink";

export function MarketHeader() {
  const { exchange, mine, unread } = useMarket();
  return (
    <header className="relative z-40 overflow-x-clip">
      {/* Three parts: logo and tabs on the left, search in the exact middle, and your things on the right. Every gap is the same size and
          grows with the window. The negative margins cancel each button's own padding, so gaps run from one drawing or word to the next.
          Smaller windows put search and money on a second row, and phones give the tabs a row of their own. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-6 lg:gap-x-6 xl:grid xl:grid-cols-[1fr_minmax(0,min(62vw-37rem,36rem))_1fr] xl:gap-x-(--nav-gap) xl:[--nav-gap:min(3.8vw-1.5rem,3rem)]">
        <nav aria-label="Main" className="contents shrink-0 items-baseline gap-3 md:flex lg:gap-6 xl:gap-(--nav-gap)">
          <Link href="/home" className="text-3xl leading-none">
            <Logo />
          </Link>
          <div className="order-last -mx-2 -my-2 flex w-[calc(100%+1rem)] items-baseline justify-between sm:justify-start sm:gap-3 md:order-none md:m-0 md:w-auto md:gap-0 lg:gap-3 xl:-mx-3 xl:gap-[calc(var(--nav-gap)-1.5rem)]">
            <Tab href="/home" label="Dashboard" />
            <Tab href="/props" label="Props" />
            <Tab href="/feed" label="Feed" unread={unread} />
            <Tab href="/exchange" label="Exchanges" />
          </div>
        </nav>
        {/* Half the row, so it never squeezes in beside the tabs. */}
        <div className="order-last flex min-w-0 grow basis-1/2 xl:order-none">
          <SearchBox />
        </div>
        <div className="contents items-center justify-end gap-(--nav-gap) xl:flex">
          <div className="relative order-last xl:order-none">
            <MoneyChip />
          </div>
          <div className="relative ml-auto flex items-center gap-2 -mr-1 xl:ml-[-7px] xl:gap-[calc(var(--nav-gap)-11px)]">
            <Notices key={exchange.id} />
            <Popover
              label="Your account"
              seed="account-menu"
              button={
                <>
                  <Face person={mine} size={44} />
                  <span className="hidden font-mono font-bold sm:inline">${mine.ticker}</span>
                </>
              }
            >
              {(close) => (
                <ul className="w-44">
                  <li>
                    <Link href="/profile" onClick={close} className={menuItem}>
                      Profile
                    </Link>
                  </li>
                  <li>
                    <Link href="/settings" onClick={close} className={menuItem}>
                      Settings
                    </Link>
                  </li>
                  <li>
                    <form action={logOut}>
                      <button type="submit" className={menuItem}>
                        Log out
                      </button>
                    </form>
                  </li>
                </ul>
              )}
            </Popover>
          </div>
        </div>
      </div>
      <Sketch seed="tape" shape="bottom" strokeWidth={1.8} className="border-t border-ink/15">
        <TickerTape
          key={exchange.id}
          label={`Prices in ${exchange.name}`}
          items={exchange.members.filter((s) => s.listed).map((s) => ({ ticker: s.ticker, price: priceOf(s), changePct: dayChange(s) }))}
        />
      </Sketch>
    </header>
  );
}

/** The green circle with a count, placed by `className` inside a `relative` parent. The link or button says the count itself. */
function Badge({ count, seed, className }: { count: number; seed: string; className: string }) {
  if (count === 0) return null;
  return (
    <Sketch as="span" aria-hidden shape="circle" seed={seed} fill={theme.green} strokeWidth={1.2} roughness={0.6} className={`absolute flex size-6 items-center justify-center font-mono text-xs font-bold ${className}`}>
      {count > 9 ? "9+" : count}
    </Sketch>
  );
}

/** Opens a page. Stays highlighted while you're on it, and can count what's new there while you're not. */
function Tab({ href, label, unread = 0 }: { href: string; label: string; unread?: number }) {
  const here = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={here ? "page" : undefined}
      className="group relative isolate flex min-h-11 items-center rounded px-2 text-xl leading-none min-[360px]:text-2xl md:px-3 focus-visible:outline-2 focus-visible:outline-ink"
    >
      {here ? (
        <Sketch as="span" aria-hidden shape="highlight" seed={`tab-${label}`} fill={theme.green} roughness={2} className="absolute inset-x-1 inset-y-1 -z-10 md:inset-x-2" />
      ) : (
        <HoverHighlight seed={`tab-hover-${label}`} />
      )}
      <span className="relative">
        {label}
        <Badge count={unread} seed={`tab-unread-${label}`} className="-top-2 left-full ml-0.5" />
      </span>
      {unread > 0 && <span className="sr-only">, {unread} new</span>}
    </Link>
  );
}

const Ago = ({ minutes }: { minutes: number }) => <span className="whitespace-nowrap">{ago(minutes)}</span>;

function Notices() {
  const { exchange, social } = useMarket();
  const { notices } = exchange;
  // The database remembers what you've read. This covers the moment before it answers.
  const [read, setRead] = useState<Notice[] | null>(null);
  const unseen = read === notices ? 0 : notices.filter((n) => !n.read).length;
  // Requests count until they're answered.
  const waiting = social.asks.length + social.invites.length;
  const unread = unseen + waiting;
  return (
    <Popover
      label={unread ? `Notifications, ${unread} new` : "Notifications"}
      seed="notices"
      onOpen={() => {
        setRead(notices);
        if (unseen) void markNoticesRead(exchange.id);
      }}
      button={
        <span className="relative">
          <svg aria-hidden width="30" height="30" viewBox="0 0 30 30" fill="none" stroke={theme.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 22.300c2-1.900 2.700-4.200 2.800-8.100.1-4.700 3-8 7.200-8.100 4.400 0 7.100 3.200 7.200 7.900.1 4.100.9 6.500 3 8.400-6.600.500-13.600.400-20.200-.1Z M12.300 25.300c.9 1.700 4.300 1.900 5.400.1 M14.900 6c0-1 .1-1.900.2-2.700" />
          </svg>
          <Badge count={unread} seed="unread" className="-top-2 -right-2.5" />
        </span>
      }
    >
      {(close) =>
        notices.length + waiting === 0 ? (
          <p className="max-w-80 px-2 py-1 text-lg">Nothing yet. Friend requests and Street chatter about you will land here.</p>
        ) : (
          <div className="max-h-[70vh] w-80 max-w-full overflow-y-auto">
            <Requests social={social} />
            <ul className={`divide-y divide-ink/15 ${waiting && notices.length ? "border-t border-ink/15" : ""}`}>
              {notices.map((n) => (
                <li key={n.key} className="px-2 py-2 text-lg leading-snug">
                  {n.kind === "chatter" ? (
                    <>
                      {n.text}
                      <span className="block">
                        <Change pct={n.changePct} className="text-base" /> {n.title ? `${n.title}, ` : ""}Street chatter, <Ago minutes={n.minutesAgo} />
                      </span>
                    </>
                  ) : n.kind === "news" || n.kind === "sec" ? (
                    <>
                      {n.kind === "news" ? "Someone posted gossip about you: " : "Friends called cap on your gossip, so your own price took a hit: "}
                      <span className="font-mono text-base font-bold">{n.text}</span>
                      <span className="block">
                        <Link href="/feed" onClick={close} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
                          {n.kind === "news" ? "See it and reply" : "See it"}
                        </Link>
                        , <Ago minutes={n.minutesAgo} />
                      </span>
                    </>
                  ) : n.kind === "left" ? (
                    <>
                      Someone you were backing left Mutuals. Your shares were cashed out for <span className="font-mono text-base font-bold">{chips(n.chips)}</span> chips.
                      <span className="block">
                        <Ago minutes={n.minutesAgo} />
                      </span>
                    </>
                  ) : (
                    <>
                      Several people backed out of you at once, so we paused trading on your stock for {priceRules.haltHours === 1 ? "an hour" : `${priceRules.haltHours} hours`}. Only you got this notice.
                      <span className="block">
                        <Link href={`/exchange#${YOUR_STOCK}`} onClick={close} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
                          Freeze or block
                        </Link>
                        , <Ago minutes={n.minutesAgo} />
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      }
    </Popover>
  );
}
