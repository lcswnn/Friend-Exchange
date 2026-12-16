"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logOut } from "@/app/(account)/actions";
import { HoverHighlight } from "@/components/sketch/HoverHighlight";
import { Sketch } from "@/components/sketch/Sketch";
import { ago, dayChange, priceOf } from "@/lib/market";
import { theme } from "@/lib/theme";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";
import { MoneyChip } from "./MoneyPanel";
import { Popover } from "./Popover";
import { SearchBox } from "./SearchBox";
import { TickerTape } from "./TickerTape";

const menuItem = "block w-full cursor-pointer rounded px-3 py-2 text-left text-xl hover:bg-green/50 focus-visible:outline-2 focus-visible:outline-ink";

export function MarketHeader() {
  const { exchange, mine } = useMarket();
  return (
    <header className="relative z-40">
      <div className="mx-auto flex max-w-[88rem] flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:gap-x-6 sm:px-6 md:flex-nowrap">
        {/* Past 88rem the row stops growing and leaves space beside it. The logo moves left by two thirds of that space and
            the tab by one third, so the gaps before, between, and after them grow evenly. */}
        <nav aria-label="Main" className="flex shrink-0 items-baseline gap-2 sm:gap-6">
          <Link href="/home" className="-translate-x-[calc(max(0px,100vw-88rem)/3)] text-2xl leading-none min-[22rem]:text-3xl">
            <span className="text-green-ink">Backed</span>
          </Link>
          <FeedTab />
        </nav>
        <div className="relative order-last flex w-full min-w-0 items-center gap-3 md:order-none md:flex-1">
          <SearchBox />
          <MoneyChip />
        </div>
        <div className="relative ml-auto flex items-center gap-2">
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
      <Sketch seed="tape" shape="bottom" strokeWidth={1.8} className="border-t border-ink/15">
        <TickerTape
          key={exchange.id}
          label={`Prices in ${exchange.name}`}
          items={exchange.members.map((s) => ({ ticker: s.ticker, price: priceOf(s), changePct: dayChange(s) }))}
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

/** Opens the feed. Stays highlighted while you're reading it, and counts what's new while you're not. */
function FeedTab() {
  const { unread } = useMarket();
  const here = usePathname() === "/feed";
  return (
    <Link
      href="/feed"
      aria-current={here ? "page" : undefined}
      className="group relative isolate flex min-h-11 -translate-x-[calc(max(0px,100vw-88rem)/6)] items-center rounded px-3 text-xl leading-none focus-visible:outline-2 focus-visible:outline-ink sm:text-2xl"
    >
      {here ? (
        <Sketch as="span" aria-hidden shape="highlight" seed="feed-tab" fill={theme.green} roughness={2} className="absolute inset-x-1 inset-y-1 -z-10" />
      ) : (
        <HoverHighlight seed="feed-tab-hover" />
      )}
      <span className="relative">
        Feed
        <Badge count={unread} seed="feed-unread" className="-top-2 left-full ml-0.5" />
      </span>
      {unread > 0 && <span className="sr-only">, {unread} new</span>}
    </Link>
  );
}

function Notices() {
  const { exchange } = useMarket();
  const [read, setRead] = useState(false);
  const { notices } = exchange;
  const unread = read ? 0 : notices.length;
  return (
    <Popover
      label={unread ? `Notifications, ${unread} new` : "Notifications"}
      seed="notices"
      onOpen={() => setRead(true)}
      button={
        <span className="relative">
          <svg aria-hidden width="30" height="30" viewBox="0 0 30 30" fill="none" stroke={theme.ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 22.300c2-1.900 2.700-4.200 2.800-8.100.1-4.700 3-8 7.200-8.100 4.400 0 7.100 3.200 7.200 7.900.1 4.100.9 6.500 3 8.400-6.600.500-13.600.400-20.200-.1Z M12.300 25.300c.9 1.700 4.300 1.900 5.400.1 M14.900 6c0-1 .1-1.900.2-2.700" />
          </svg>
          <Badge count={unread} seed="unread" className="-top-2 -right-2.5" />
        </span>
      }
    >
      {() =>
        notices.length === 0 ? (
          <p className="px-2 py-1 text-lg">Nothing yet. News about you lands here.</p>
        ) : (
          <ul className="w-80 max-w-full divide-y divide-ink/15">
            {notices.map((n) => (
              <li key={n.key} className="px-2 py-2 text-lg leading-snug">
                {n.text} <span className="font-mono text-xs whitespace-nowrap">{ago(n.minutesAgo)}</span>
              </li>
            ))}
          </ul>
        )
      }
    </Popover>
  );
}
