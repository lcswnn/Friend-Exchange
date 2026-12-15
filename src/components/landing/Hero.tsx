import { Sketch } from "@/components/sketch/Sketch";
import { SketchButton } from "@/components/sketch/SketchButton";
import { sampleStocks } from "@/lib/mock";
import { theme } from "@/lib/theme";
import { TickerTape } from "@/components/market/TickerTape";

export function Hero() {
  return (
    <section className="mx-auto flex max-w-6xl flex-col items-center px-4 pt-16 pb-10 text-center sm:px-6 sm:pt-24">
      <p className="mb-4 font-mono text-sm tracking-widest uppercase">
        Play money · Made for group chats
      </p>
      <h1 className="text-5xl leading-[1.05] sm:text-7xl">
        YOUR GROUP CHAT NEEDS A{" "}
        <Sketch
          as="span"
          shape="highlight"
          seed="hero-highlight"
          fill={theme.green}
          roughness={2}
          className="inline-block px-1"
        >
          MARKET
        </Sketch>{" "}
      </h1>
      <p className="mt-6 max-w-xl text-2xl sm:text-3xl">
        Back the ones crushing it. Sell the ones fumbling.
      </p>
      <div className="mt-10 flex flex-wrap items-center justify-center gap-6">
        <SketchButton href="/signup" size="lg" seed="hero-cta">
          Claim your ticker →
        </SketchButton>
        <SketchButton
          href="#how-it-works"
          variant="ghost"
          size="lg"
          seed="hero-how"
        >
          See how it works
        </SketchButton>
      </div>
      <Sketch
        seed="hero-tape"
        fill={theme.paper}
        className="mt-14 w-full max-w-3xl px-2"
      >
        <TickerTape items={sampleStocks} label="Sample ticker tape" />
      </Sketch>
    </section>
  );
}
