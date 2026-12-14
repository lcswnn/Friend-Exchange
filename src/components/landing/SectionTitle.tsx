import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";

export function SectionTitle({ kicker, title, seed }: { kicker: string; title: string; seed: string }) {
  return (
    <div className="mb-10 text-center">
      <p className="font-mono text-sm tracking-widest uppercase">{kicker}</p>
      <h2 className="mt-2 text-4xl sm:text-5xl">
        <Sketch as="span" shape="bottom" seed={seed} stroke={theme.green} strokeWidth={4} roughness={1.8} className="inline-block px-1">
          {title}
        </Sketch>
      </h2>
    </div>
  );
}
