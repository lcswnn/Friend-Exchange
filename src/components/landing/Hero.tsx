import { Sketch } from "@/components/sketch/Sketch";
import { SketchButton } from "@/components/sketch/SketchButton";
import { theme } from "@/lib/theme";

/** Only words, in one centered stack: four headline lines on a phone, two on anything wider. Sizes and gaps are in globals.css. */
export function Hero() {
  return (
    <section className="hero px-4 text-center sm:px-6">
      <h1 className="hero-title">
        YOUR <br className="sm:hidden" />
        FRIENDS <br />
        ARE GOING <br className="sm:hidden" />
        <span className="relative isolate inline-block sm:ml-[0.08em]">
          {/* Wider than the word, like HoverHighlight: Safari only paints inside the animated box, and the streak's rough ends run past the word. */}
          <span aria-hidden className="marker-swipe pointer-events-none absolute inset-y-0 -inset-x-[0.25em] -z-10">
            <Sketch as="span" shape="highlight" seed="hero-highlight" fill={theme.green} roughness={2} className="absolute inset-y-0 inset-x-[0.25em]" />
          </span>
          PUBLIC
        </span>
      </h1>
      <div className="hero-pitch">
        <p>
          Back the friends crushing it. <br className="sm:hidden" />
          Bail on the ones fumbling.
        </p>
        <SketchButton href="/signup" size="fit" seed="hero-cta" className="mt-[1em]">
          Claim your ticker
        </SketchButton>
      </div>
    </section>
  );
}
