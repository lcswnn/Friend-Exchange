"use client";
import { Fragment, useState } from "react";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { ago, bigHolding, chips, type FeedItem, type Stock } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { theme } from "@/lib/theme";
import { Change } from "./Change";
import { ExchangePicker } from "./ExchangePicker";
import { Face } from "./Face";
import { useMarket } from "./MarketProvider";
import { NewsItem } from "./NewsItem";
import { PostNews } from "./PostNews";
import { Report } from "./Report";
import { ShareChatter } from "./ShareChatter";

const PAGE = 10;

/** Everything that happens in the exchange, newest first: trades, prop results, gossip, seasons, big price moves, Street chatter, and new listings. */
export function FeedPanel() {
  const { exchange, aiOn } = useMarket();
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-4xl leading-tight">The feed</h1>
        <ExchangePicker />
      </div>
      {aiOn && <PostNews key={`news ${exchange.id}`} />}
      <FeedList key={exchange.id} />
    </div>
  );
}

function FeedList() {
  const { exchange } = useMarket();
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      {exchange.feed.length === 0 ? (
        <p className="mt-2 text-lg">Quiet so far. Everything your friends do here shows up in this list.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink/15">
          {exchange.feed.slice(0, shown).map((item) => (
            <li key={item.key} className="flex gap-4 py-4">
              <Item item={item} />
            </li>
          ))}
        </ul>
      )}
      {exchange.feed.length > shown && (
        <ActionButton variant="ghost" seed="feed-more" onClick={() => setShown(shown + PAGE)} className="mt-2">
          Show older
        </ActionButton>
      )}
    </>
  );
}

function Item({ item }: { item: FeedItem }) {
  const { exchange, me } = useMarket();
  const person = (id: string) => exchange.members.find((s) => s.id === id);
  const about = person(item.about);
  if (!about) return null;

  if (item.kind === "trade") {
    const who = person(item.who);
    return who ? <TradeItem item={item} who={who} about={about} /> : null;
  }
  if (item.kind === "props" || item.kind === "season") {
    return (
      <>
        <Face person={about} size={52} />
        <div className="min-w-0 flex-1 self-center">
          <p className="text-xl leading-snug">
            {item.kind === "props" ? (
              <>
                {about.id === me ? "You" : about.name} went {item.hits} for {item.legs} on props
                {Math.abs(item.changePct) >= 0.05 && (
                  <>
                    , <WithTickers text={`$${about.ticker}`} /> <Change pct={item.changePct} className="text-lg" />
                  </>
                )}
              </>
            ) : (
              <>
                {about.id === me ? "You" : about.name} won season {item.number} with <span className="font-mono text-lg">{chips(item.netWorth)}</span> chips. Everyone starts fresh.
                {item.last.length > 0 && ` ${item.last.map((id) => (id === me ? "You" : person(id)?.name ?? "Someone")).join(" and ")} came in last.`}
              </>
            )}
          </p>
          <p className="mt-1 text-lg">
            <Time minutes={item.minutesAgo} />
          </p>
        </div>
      </>
    );
  }
  if (item.kind === "move" || item.kind === "listed" || item.kind === "delisted") {
    return (
      <>
        <Face person={about} size={52} />
        <div className="min-w-0 flex-1 self-center">
          <p className="text-xl leading-snug">
            <WithTickers text={`$${about.ticker}`} />{" "}
            {item.kind === "delisted" ? (
              "left the exchange. Everyone backing them was cashed out."
            ) : item.kind === "listed" ? (
              item.back ? (
                "is back on the exchange"
              ) : (
                <>
                  just listed at <span className="font-mono text-lg">${priceRules.ipoPrice.toFixed(2)}</span>
                </>
              )
            ) : (
              <>
                {item.changePct >= 0 ? "jumped" : "dropped"} <Change pct={item.changePct} className="text-lg" /> in a day, to{" "}
                <span className="font-mono text-lg">${item.price.toFixed(2)}</span>
              </>
            )}
          </p>
          <p className="mt-1 text-lg">
            <Time minutes={item.minutesAgo} />
          </p>
        </div>
      </>
    );
  }
  if (item.kind === "news") {
    const by = person(item.by);
    return by ? <NewsItem item={item} about={about} by={by} /> : null;
  }
  return (
    <>
      <Sketch as="span" aria-hidden shape="circle" seed="chatter" fill={theme.ink} fillStyle="hachure" hachureGap={6} className="flex size-13 shrink-0 items-center justify-center">
        <span className="rounded-full bg-paper px-2 text-2xl leading-tight">?</span>
      </Sketch>
      <div className="min-w-0 flex-1">
        <p className="text-xl leading-snug">
          <WithTickers text={item.text} />
        </p>
        <p className="mt-1 text-lg">
          <Change pct={item.changePct} className="text-base" /> {item.title}, Street chatter, <Time minutes={item.minutesAgo} />
          <Dot />
          <ShareChatter person={about} text={item.text} changePct={item.changePct} />
        </p>
      </div>
    </>
  );
}

/** What happened to a reason that isn't showing, told only to whoever wrote it. */
const reasonNote = {
  waiting: "Checking your reason. Friends see it in a moment.",
  refused: "Your reason was off the exchange, so nobody saw it.",
  unchecked: "We couldn't check your reason, so nobody saw it.",
};

function TradeItem({ item, who, about }: { item: Extract<FeedItem, { kind: "trade" }>; who: Stock; about: Stock }) {
  const { me } = useMarket();
  const name = who.id === me ? "You" : who.name;
  const them = about.id === me ? "you" : <WithTickers text={`$${about.ticker}`} />;
  const big = item.side === "back" && item.held !== undefined ? bigHolding(item.held, item.shares) : null;
  return (
    <>
      <Face person={who} size={52} />
      <div className="min-w-0 flex-1">
        <p className="text-xl leading-snug">
          {item.side === "out" && item.held === 0 ? (
            <>
              {name} dumped every share of {them}, all <span className="font-mono text-lg">{item.shares}</span>
            </>
          ) : (
            <>
              {name} {item.side === "back" ? "backed" : "backed out of"} {them} {item.side === "back" ? "with" : "by"} <span className="font-mono text-lg">{item.shares}</span> {item.shares === 1 ? "share" : "shares"}
            </>
          )}
          {who.id === about.id && (
            <Sketch as="span" seed="insider" fill={theme.green} strokeWidth={1.2} roughness={0.8} className="ml-2 inline-block px-2 text-base whitespace-nowrap">
              Insider trading
            </Sketch>
          )}
        </p>
        {big && (
          <p className="text-xl leading-snug">
            {name} now {who.id === me ? "own" : "owns"} {big} of {them}.
          </p>
        )}
        {item.caption && <p className="text-xl leading-snug wrap-break-word">“{item.caption}”</p>}
        {item.captionState && <p className="text-lg leading-snug italic">{reasonNote[item.captionState]}</p>}
        <p className="mt-1 text-lg">
          <span className="font-mono text-base">${item.price.toFixed(2)}</span> a share, <Time minutes={item.minutesAgo} />
          {item.caption && who.id !== me && <Report person={who} trade={Number(item.key.replace("trade-", ""))} before={<Dot />} />}
        </p>
      </div>
    </>
  );
}

const Dot = () => (
  <span aria-hidden className="mx-2">
    ·
  </span>
);

export function Time({ minutes }: { minutes: number }) {
  return <span className="whitespace-nowrap">{ago(minutes)}</span>;
}

/** Text where each member's $TICKER opens their chart. */
export function WithTickers({ text }: { text: string }) {
  const { exchange, view } = useMarket();
  return text.split(/(\$[A-Z]{2,5}\b)/).map((part, i) => {
    const stock = exchange.members.find((s) => `$${s.ticker}` === part);
    if (!stock) return <Fragment key={i}>{part}</Fragment>;
    return (
      <button key={i} type="button" onClick={() => view(stock.id)} className="cursor-pointer rounded font-mono font-bold underline decoration-ink/30 underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink">
        {part}
      </button>
    );
  });
}
