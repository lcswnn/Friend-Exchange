"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { markFeedRead } from "@/app/(market)/actions";
import { EXCHANGE_COOKIE } from "@/lib/exchange-rules";
import { unreadIn, type Exchange, type Stock } from "@/lib/market";

/** How often an open page asks for new prices and trades. */
const REFRESH_MS = 15_000;

type Market = {
  /** Your account id. */
  me: string;
  exchanges: Exchange[];
  /** The one exchange on screen. Prices and chips are never mixed between exchanges. */
  exchange: Exchange;
  /** Your own stock in that exchange. */
  mine: Stock;
  /** The stock on the dashboard's big chart. Yours unless you pick someone. */
  viewing: Stock;
  /** Feed items in this exchange you haven't seen yet. */
  unread: number;
  /** Posting news is set up on this server. */
  newsOn: boolean;
  openExchange: (id: string) => void;
  /** Shows a person on the dashboard, switching exchange if they're not in this one. */
  view: (personId: string, exchangeId?: string) => void;
};

const MarketContext = createContext<Market | null>(null);

export function useMarket(): Market {
  const market = useContext(MarketContext);
  if (!market) throw new Error("useMarket needs a MarketProvider");
  return market;
}

type Props = { me: string; exchanges: Exchange[]; /** The exchange to show first. */ opening: string; newsOn: boolean; children: ReactNode };

/** Holds what you're looking at, shared by every page in the signed-in part of the site. */
export function MarketProvider({ me, exchanges, opening, newsOn, children }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [exchangeId, setExchangeId] = useState(opening);
  const [personId, setPersonId] = useState(me);

  // Creating or joining an exchange changes which one opens, even if this page was kept in the background.
  const [opened, setOpened] = useState(opening);
  if (opened !== opening) {
    setOpened(opening);
    setExchangeId(opening);
  }

  const exchange = exchanges.find((e) => e.id === exchangeId) ?? exchanges[0];
  const find = (id: string) => exchange.members.find((s) => s.id === id);
  const mine = find(me)!;

  // Being on the feed page counts as reading it, including anything that arrives while you're there.
  // The database remembers for next time; this covers the moment before it answers.
  const reading = path === "/feed";
  const [read, setRead] = useState<FeedRead>(null);
  if (reading && read !== exchange.feed) setRead(exchange.feed);
  useEffect(() => {
    if (reading) void markFeedRead(exchange.id);
  }, [reading, exchange.id, exchange.feed]);

  useLiveMarket();

  const open = (id: string) => {
    setExchangeId(id);
    rememberExchange(id);
  };
  const market: Market = {
    me,
    exchanges,
    exchange,
    mine,
    viewing: find(personId) ?? mine,
    unread: read === exchange.feed ? 0 : unreadIn(exchange.feed, exchange.feedSeen, me),
    newsOn,
    openExchange(id) {
      open(id);
      setPersonId(me);
    },
    view(id, inExchange) {
      if (inExchange && inExchange !== exchange.id) open(inExchange);
      setPersonId(id);
      if (path !== "/home") router.push("/home");
      window.scrollTo({ top: 0 });
    },
  };
  return <MarketContext value={market}>{children}</MarketContext>;
}

type FeedRead = Exchange["feed"] | null;

/** Opens the same exchange next time. */
function rememberExchange(id: string) {
  document.cookie = `${EXCHANGE_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
}

/** Keeps prices, trades, and the feed fresh while the page is on screen, and right away when you come back to it. */
function useLiveMarket() {
  const router = useRouter();
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(look, REFRESH_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);
}
