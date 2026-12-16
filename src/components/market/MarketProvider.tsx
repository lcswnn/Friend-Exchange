"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { unreadIn, type Exchange, type Stock } from "@/lib/market";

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

/** Holds what you're looking at, shared by every page in the signed-in part of the site. */
export function MarketProvider({ me, exchanges, children }: { me: string; exchanges: Exchange[]; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [exchangeId, setExchangeId] = useState(exchanges[0].id);
  const [personId, setPersonId] = useState(me);

  const exchange = exchanges.find((e) => e.id === exchangeId) ?? exchanges[0];
  const find = (id: string) => exchange.members.find((s) => s.id === id);
  const mine = find(me)!;

  // Being on the feed page counts as reading it, including anything that arrives while you're there.
  const [read, setRead] = useState<Record<string, string>>({});
  const newest = exchange.feed[0]?.key;
  if (path === "/feed" && newest && read[exchange.id] !== newest) setRead({ ...read, [exchange.id]: newest });

  const market: Market = {
    me,
    exchanges,
    exchange,
    mine,
    viewing: find(personId) ?? mine,
    unread: unreadIn(exchange.feed, read[exchange.id] ?? exchange.feedSeen, me),
    openExchange(id) {
      setExchangeId(id);
      setPersonId(me);
    },
    view(id, inExchange) {
      const here = !inExchange || inExchange === exchange.id;
      if (!here) setExchangeId(inExchange);
      setPersonId(id);
      if (path !== "/home") router.push("/home");
      window.scrollTo({ top: 0 });
    },
  };
  return <MarketContext value={market}>{children}</MarketContext>;
}
