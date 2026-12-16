"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { markFeedRead } from "@/app/(market)/actions";
import { EXCHANGE_COOKIE } from "@/lib/exchange-rules";
import { FIRST_WAIT_MS, nextWait, spread } from "@/lib/live";
import { unreadIn, type Exchange, type Social, type Stock } from "@/lib/market";

type Market = {
  /** Your account id. */
  me: string;
  exchanges: Exchange[];
  social: Social;
  /** The one exchange on screen. Prices and chips are never mixed between exchanges. */
  exchange: Exchange;
  /** Your own stock in that exchange. */
  mine: Stock;
  /** The stock on the dashboard's big chart. Yours unless you pick someone. */
  viewing: Stock;
  /** Feed items in this exchange you haven't seen yet. */
  unread: number;
  /** This server can check what people write. Without that, there's no posting news or giving reasons for trades. */
  aiOn: boolean;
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

type Props = { me: string; exchanges: Exchange[]; social: Social; /** The exchange to show first. */ opening: string; aiOn: boolean; children: ReactNode };

/** Holds what you're looking at, shared by every page in the signed-in part of the site. */
export function MarketProvider({ me, exchanges, social, opening, aiOn, children }: Props) {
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
    social,
    exchange,
    mine,
    viewing: find(personId) ?? mine,
    unread: read === exchange.feed ? 0 : unreadIn(exchange.feed, exchange.feedSeen, me),
    aiOn,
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
    let timer: ReturnType<typeof setTimeout>;
    let wait = FIRST_WAIT_MS;
    let seen: string | undefined;
    let looking = false;
    let stopped = false;

    const look = async () => {
      clearTimeout(timer);
      if (looking || document.visibilityState !== "visible") return;
      looking = true;
      const version = await latestVersion();
      looking = false;
      if (stopped) return;
      const changed = typeof version === "string" && version !== seen;
      // The version was read before this reload, so a change that lands in between is caught next time.
      if (changed || version === null) router.refresh();
      if (changed) seen = version;
      wait = nextWait(wait, changed);
      timer = setTimeout(look, spread(wait, Math.random()));
    };
    const onVisible = () => {
      wait = FIRST_WAIT_MS;
      void look();
    };
    timer = setTimeout(look, spread(wait, Math.random()));
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
}

/** Changes whenever something you can see does. Null if the server can't tell, and undefined if it didn't answer. */
async function latestVersion(): Promise<string | null | undefined> {
  try {
    const response = await fetch("/changes", { cache: "no-store" });
    return response.ok ? ((await response.json()) as { version: string | null }).version : undefined;
  } catch {
    return undefined;
  }
}
