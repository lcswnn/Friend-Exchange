"use client";
import { useState, useTransition } from "react";
import { replyToNews, voteOnNews } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { SketchField } from "@/components/sketch/SketchField";
import { ago, type FeedItem, type Stock } from "@/lib/market";
import { STATEMENT_MAX, newsStatus } from "@/lib/news-rules";
import { theme } from "@/lib/theme";
import { Change } from "./Change";
import { Face } from "./Face";
import { WithTickers } from "./FeedPanel";
import { useMarket } from "./MarketProvider";
import { Report } from "./Report";

type News = Extract<FeedItem, { kind: "news" }>;

const dot = (
  <span aria-hidden className="mx-2">
    ·
  </span>
);

/** A headline, where it stands, and the buttons to confirm it or call cap. */
export function NewsItem({ item, about, by }: { item: News; about: Stock; by: Stock }) {
  const { me, aiOn } = useMarket();
  const moved = Math.abs(item.changePct) >= 0.05;
  return (
    <>
      <Face person={about} size={52} />
      <div className="min-w-0 flex-1">
        <p className={`font-mono leading-snug font-bold wrap-break-word ${item.state === "reversed" ? "line-through decoration-2" : ""}`}>
          <WithTickers text={item.headline} />
        </p>
        <p className="mt-1 text-lg leading-snug">
          {moved && <Change pct={item.changePct} className="mr-2 text-base" />}
          {newsStatus(item)}
        </p>
        {item.state === "reversed" && (
          <p className="mt-1 text-lg leading-snug">
            <Sketch as="span" seed="sec" fill={theme.red} strokeWidth={1.2} roughness={0.8} className="mr-2 inline-block px-2 text-base whitespace-nowrap">
              SEC investigation
            </Sketch>
            {by.id === me ? "You were fined for it." : `${by.name} was fined for it.`}
          </p>
        )}
        {item.statement && (
          <p className="mt-1 text-xl leading-snug wrap-break-word">
            {about.id === me ? "You" : about.name} replied: “{item.statement}”
          </p>
        )}
        {item.canVote && <Vote item={item} />}
        <p className="mt-1 text-lg">
          {by.id === me ? "You" : by.name}
          {item.invested !== undefined && by.id !== about.id && (item.invested ? <>, a <b className="font-mono text-base">${about.ticker}</b> shareholder,</> : <>, with no <b className="font-mono text-base">${about.ticker}</b> shares,</>)} posted this{" "}
          <span className="whitespace-nowrap">{ago(item.minutesAgo)}</span>
          {by.id !== me && <Report person={by} news={item.id} before={dot} />}
        </p>
        {about.id === me && by.id !== me && !item.statement && aiOn && <Reply news={item.id} />}
      </div>
    </>
  );
}

function Vote({ item }: { item: News }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const cast = (vote: "confirm" | "cap") =>
    start(async () => {
      setError((await voteOnNews(item.id, vote)).error);
    });
  return (
    <div className="my-3">
      <div role="group" aria-label="Is it true?" className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {(["confirm", "cap"] as const).map((vote) => {
          const count = vote === "confirm" ? item.confirms : item.caps;
          return (
            <ActionButton key={vote} variant={item.myVote === vote ? "primary" : "ghost"} seed={`vote-${vote}`} aria-pressed={item.myVote === vote} disabled={pending} onClick={() => cast(vote)}>
              {vote === "confirm" ? "It's true" : "That's cap"}
              {count > 0 && <span className="font-mono text-base font-bold">{count}</span>}
            </ActionButton>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-lg text-red-ink">
          {error}
        </p>
      )}
    </div>
  );
}

/** The person the news is about can answer it once. */
function Reply({ news }: { news: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <ActionButton variant="ghost" seed="reply" onClick={() => setOpen(true)} className="mt-2">
        Reply
      </ActionButton>
    );
  }
  return (
    <form
      noValidate
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          setError((await replyToNews(news, text)).error);
        });
      }}
    >
      <SketchField label="Your side of it" name={`reply-${news}`} autoFocus autoComplete="off" maxLength={STATEMENT_MAX} value={text} onChange={(e) => setText(e.target.value)} error={error} hint="You get one reply, and everyone sees it." />
      <div className="mt-2 flex flex-wrap gap-4">
        <ActionButton type="submit" seed="reply-go" disabled={pending || !text.trim()}>
          Send
        </ActionButton>
        <ActionButton variant="ghost" seed="reply-no" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </ActionButton>
      </div>
    </form>
  );
}
