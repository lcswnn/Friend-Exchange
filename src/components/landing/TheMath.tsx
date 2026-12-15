import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";
import { SectionTitle } from "./SectionTitle";

const factors = [
  {
    name: "Fundamentals",
    tag: "what you actually do",
    body: "Starts at $10. Moves only on news your friends confirm. Never fades, and never drops below $1.",
  },
  {
    name: "Hype",
    tag: "what your friends think",
    body: "Every share backed pushes it up; every share sold pulls it down. When nobody's trading it cools off, losing half its extra each 3 days.",
  },
  {
    name: "Market",
    tag: "the world keeps turning",
    body: "Ticks up and down all day, up to ±1% a day, plus the odd bit of Street chatter. Never more than 10% from what friends and news made it.",
  },
];

const tiers = [
  { tier: "Minor", up: "+2%", down: "−1%" },
  { tier: "Solid", up: "+5%", down: "−3%" },
  { tier: "Major", up: "+10%", down: "−6%" },
  { tier: "Legendary", up: "+20%", down: "−10%" },
];

const guardrails = [
  "Bad news moves nothing until friends confirm it. Good news moves a little (×0.25) as a rumor right away.",
  "News can move a stock at most +20% or −10% in a day.",
  "A stock that swings more than 40% in a day halts trading for an hour.",
  "Post news your friends dispute and you get an SEC investigation: −3% on your own stock.",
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
            className="p-5"
          >
            <h3 className="text-3xl">{f.name}</h3>
            <p className="font-mono text-sm text-green-ink">{f.tag}</p>
            <p className="mt-3 text-lg leading-snug">{f.body}</p>
          </Sketch>
        ))}
      </ul>

      <div className="mt-14 grid gap-10 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-3xl">How big is the news?</h3>
          <p className="mb-4 text-lg">
            AI sorts each post into a tier. It never picks the number; the game
            does.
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
                    <td className="py-1.5 font-bold text-green-ink">{t.up}</td>
                    <td className="py-1.5 font-bold text-red-ink">{t.down}</td>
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
