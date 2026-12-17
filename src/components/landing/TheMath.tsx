import { Sketch } from "@/components/sketch/Sketch";
import { priceExample as jake } from "@/lib/mock";
import { priceRules as rules } from "@/lib/price-rules";
import { hourText } from "@/lib/props";
import { theme } from "@/lib/theme";
import { SectionTitle } from "./SectionTitle";

/** 0.05 → "5%" */
const pct = (n: number) => `${Number((n * 100).toFixed(2))}%`;
const up = (n: number) => `+${pct(n)}`;
const down = (n: number) => `−${pct(n)}`;

const factors = [
  {
    name: "Fundamentals",
    tag: "what you actually do",
    body: `Starts at $${rules.ipoPrice}. Moves on how your props go and what friends post about you, and never fades by itself. It can't drop below $${rules.fundamentalsFloor}.`,
    value: `$${jake.fundamentals.toFixed(2)}`,
    why: `$${rules.ipoPrice}, then ${up(jake.propsPct / 100)} for going 3 for 3 and ${up(rules.news[jake.news].up)} for ${jake.newsText}`,
  },
  {
    name: "Hype",
    tag: "what your friends think",
    body: "Starts at 1. Every share backed pushes it up, and every share sold pulls it down. It can't drop below 1.",
    value: `× ${jake.hype.toFixed(2)}`,
    why: `${jake.shares} shares backed, +${rules.hypeStep} each`,
  },
  {
    name: "Market",
    tag: "the world keeps turning",
    body: `Starts at 1 and drifts by itself. It can't go more than ${pct(rules.marketMax - 1)} from what you and your friends made the price.`,
    value: `× ${jake.market.toFixed(3)}`,
    why: "a slightly slow week",
  },
];

const tugs = [
  {
    name: "Hype cools off",
    body: `With nobody trading, hype slides back toward 1. Half the extra is gone every ${rules.hypeHalfLifeDays} days, so $${jake.ticker}'s ${jake.hype.toFixed(2)} would cool to ${jake.hypeAfterHalfLife.toFixed(2)}.`,
  },
  {
    name: "Daily ticks",
    body: `Every stock wanders up and down all day, at most ${pct(rules.tickMax)} from where it opened. The further the market has drifted from 1, the harder it gets pulled back.`,
  },
  {
    name: "Street chatter",
    body: `Once a day, made-up traders move every stock ${pct(rules.chatterMin)} to ${pct(rules.chatterMax)}, up or down. That fades over the following days.`,
  },
];

const tiers = [
  { tier: "Minor", ...rules.news.minor },
  { tier: "Solid", ...rules.news.solid },
  { tier: "Major", ...rules.news.major },
  { tier: "Legendary", ...rules.news.legendary },
];

const guardrails = [
  `Bad news moves nothing until friends confirm it. Good news moves a little (×${rules.rumor}) as a rumor right away.`,
  `Gossip can move a stock at most ${up(rules.newsDayUp)} or ${down(rules.newsDayDown)} in a day.`,
  `A stock that swings more than ${pct(rules.haltSwing)} in a day halts trading for ${rules.haltHours === 1 ? "an hour" : `${rules.haltHours} hours`}.`,
  `Post gossip your friends dispute and you get an SEC investigation: ${down(rules.secFine)} on your own stock.`,
  `There are ${rules.sharesPerStock} shares of each person, and nobody can have more than ${rules.maxOwned} of them.`,
  `Trading runs from ${hourText(rules.tradeFromHour)} to ${hourText(rules.tradeToHour)}, so nobody can crash you at 3am.`,
];

export function TheMath() {
  return (
    <section id="the-math" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <SectionTitle kicker="" title="The math" seed="title-math" />

      <p className="mb-8 text-center font-mono text-xl font-bold sm:text-2xl">
        Price = Fundamentals × Hype × Market
      </p>

      <ul className="grid gap-6 md:grid-cols-3">
        {factors.map((f, i) => (
          <Sketch
            as="li"
            key={f.name}
            seed={`factor-${i}`}
            fill={theme.paper}
            className="flex flex-col p-5"
          >
            <h3 className="text-3xl">{f.name}</h3>
            <p className="font-mono text-sm font-bold text-green">{f.tag}</p>
            <p className="mt-3 mb-4 text-lg leading-snug">{f.body}</p>
            <p className="mt-auto font-mono text-2xl font-bold">{f.value}</p>
            <p className="text-lg leading-snug">{f.why}</p>
          </Sketch>
        ))}
      </ul>
      <p className="mt-8 text-center text-2xl">
        So <span className="font-mono font-bold">${jake.ticker}</span> trades at{" "}
        <span className="font-mono font-bold text-green">
          ${jake.price.toFixed(2)}
        </span>
      </p>

      <div className="mt-14">
        <h3 className="mb-2 text-center text-3xl">What tugs on it every day</h3>
        <p className="mx-auto mb-6 max-w-2xl text-center text-lg">
          Prices keep moving even when nobody trades or posts.
        </p>
        <ul className="grid gap-6 md:grid-cols-3">
          {tugs.map((t, i) => (
            <li key={t.name} className="flex gap-3">
              <Sketch
                as="span"
                shape="circle"
                seed={`tug-${i}`}
                fill={theme.green}
                className="mt-2 size-4 shrink-0"
              />
              <div>
                <h4 className="text-2xl">{t.name}</h4>
                <p className="mt-1 text-lg leading-snug">{t.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-14 grid gap-10 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-3xl">How big is the gossip?</h3>
          <p className="mb-4 text-lg">
            AI sorts each post into a tier. It never picks the number; the game
            does. You can&apos;t post about yourself.
          </p>
          <Sketch seed="tier-table" fill="#FFFFFF" className="p-4">
            <table className="w-full text-left">
              <thead>
                <tr className="text-xl">
                  <th className="py-1 font-normal">Tier</th>
                  <th className="py-1 font-normal">Good news</th>
                  <th className="py-1 font-normal">Bad news</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {tiers.map((t) => (
                  <tr key={t.tier} className="border-t border-ink/15">
                    <td className="py-1.5 font-hand text-xl">{t.tier}</td>
                    <td className="py-1.5 font-bold text-green">{up(t.up)}</td>
                    <td className="py-1.5 font-bold text-red-ink">{down(t.down)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Sketch>
        </div>
        <div>
          <h3 className="mb-2 text-3xl">Guardrails</h3>
          <p className="mb-4 text-lg">
            Built so it feels like hyping and roasting, never a pile-on.
          </p>
          <ul className="flex flex-col gap-3">
            {guardrails.map((g, i) => (
              <li key={i} className="flex gap-3 text-lg leading-snug">
                <Sketch
                  as="span"
                  shape="circle"
                  seed={`guard-${i}`}
                  fill={theme.green}
                  className="mt-1 size-4 shrink-0"
                />
                <span>{g}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
