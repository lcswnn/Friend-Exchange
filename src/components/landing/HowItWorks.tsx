import { Sketch } from "@/components/sketch/Sketch";
import { sampleFeed, sampleStocks, type SampleFeedItem } from "@/lib/mock";
import { theme } from "@/lib/theme";
import { Change } from "@/components/market/Change";
import { SectionTitle } from "./SectionTitle";
import { StockCard } from "./StockCard";

const steps = [
  {
    title: "Claim your ticker",
    body: "Sign in with your email, pick a 2–5 letter ticker like $JAKE, and tweak your doodle. You list at $10.",
  },
  {
    title: "Back your friends",
    body: "You get 1,000 play chips. Back the friends you believe in, back out of the ones fumbling. Add a one-line reason if you're feeling bold.",
  },
  {
    title: "Post the news",
    body: "“jake finally ran the half marathon.” AI turns it into a headline, friends confirm it, and the stock moves.",
  },
];

function FeedItem({ item, i }: { item: SampleFeedItem; i: number }) {
  if (item.kind === "news") {
    return (
      <Sketch as="li" seed={`feed-${i}`} fill="#FFFFFF" className="p-4">
        <p className="font-mono text-xs tracking-widest uppercase">
          News · {item.detail}
        </p>
        <p className="mt-1 font-mono text-base font-bold leading-snug sm:text-lg">
          {item.headline}
        </p>
        <Change pct={item.changePct} className="mt-1 inline-block text-sm" />
      </Sketch>
    );
  }
  if (item.kind === "trade") {
    return (
      <Sketch as="li" seed={`feed-${i}`} fill={theme.paper} className="p-4">
        <p className="text-xl">
          <span className="font-bold">{item.who}</span> backed{" "}
          <span className="font-mono font-bold">${item.ticker}</span>{" "}
          <span className="font-mono">×{item.shares}</span>
        </p>
        <p className="mt-1 text-lg italic">“{item.caption}”</p>
      </Sketch>
    );
  }
  return (
    <Sketch
      as="li"
      seed={`feed-${i}`}
      fill={theme.paper}
      fillStyle="hachure"
      hachureGap={9}
      className="p-4"
    >
      <p>
        <Sketch
          as="span"
          seed="chatter-tag"
          fill={theme.green}
          strokeWidth={1.2}
          roughness={0.8}
          className="inline-block px-3 py-1.5 font-mono text-xs font-bold tracking-widest uppercase"
        >
          Street chatter
        </Sketch>
      </p>
      <p className="mt-2 text-xl leading-snug">{item.text}</p>
      <Change pct={item.changePct} className="mt-1 inline-block text-sm" />
    </Sketch>
  );
}

export function HowItWorks() {
  return (
    <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <SectionTitle
        kicker="A run-through"
        title="How it works"
        seed="title-how"
      />
      <p className="mx-auto mb-10 max-w-2xl text-center text-2xl">
        Meet Jake, Maya, and Dev. They made an exchange for their group chat.
        Their friends are trading their stocks based on what&apos;s been going on
        recently.
      </p>

      <ul className="grid gap-6 md:grid-cols-3">
        {sampleStocks.map((s, i) => (
          <li
            key={s.ticker}
            className="reveal"
            style={{ animationDelay: `${i * 80}ms` }}
          >
            <StockCard stock={s} />
          </li>
        ))}
      </ul>

      <ol className="mt-16 grid gap-6 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <Sketch
              shape="circle"
              seed={`step-${i}`}
              fill={theme.green}
              className="flex size-12 shrink-0 items-center justify-center font-mono text-xl font-bold"
            >
              {i + 1}
            </Sketch>
            <div>
              <h3 className="text-2xl">{s.title}</h3>
              <p className="mt-1 text-lg leading-snug">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mx-auto mt-16 max-w-2xl">
        <h3 className="mb-4 text-center text-3xl">What the feed looked like</h3>
        <ul className="flex flex-col gap-4">
          {sampleFeed.map((item, i) => (
            <FeedItem key={i} item={item} i={i} />
          ))}
        </ul>
      </div>
    </section>
  );
}
