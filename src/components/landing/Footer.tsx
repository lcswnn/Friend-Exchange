import { Sketch } from "@/components/sketch/Sketch";
import { SketchButton } from "@/components/sketch/SketchButton";
import { theme } from "@/lib/theme";

export function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-4 pt-10 pb-16 text-center sm:px-6">
      <h2 className="text-4xl sm:text-5xl">
        Your group chat needs a{" "}
        <Sketch as="span" shape="highlight" seed="footer-market" fill={theme.green} roughness={2} className="inline-block px-1">
          market
        </Sketch>
        .
      </h2>
      <div className="mt-8">
        <SketchButton href="/signup" size="lg" seed="footer-cta">
          Claim your ticker →
        </SketchButton>
      </div>
      <Sketch shape="bottom" seed="footer-rule" className="mx-auto mt-16 h-2 max-w-md" />
      <p className="mt-6 text-lg">Play money only. Never real money. Friend Exchange is a working title.</p>
    </footer>
  );
}
