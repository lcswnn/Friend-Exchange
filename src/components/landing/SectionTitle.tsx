import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";

export function SectionTitle({ kicker, title, seed }: { kicker: string; title: string; seed: string }) {
  return (
    <div className="mb-10 text-center">
      <p className="font-mono text-sm tracking-widest uppercase">{kicker}</p>
      <h2 className="mt-2 text-4xl sm:text-5xl">
        <Sketch as="span" shape="highlight" seed={seed} fill={theme.green} roughness={2} className="inline-block px-1">
          {title}
        </Sketch>
      </h2>
    </div>
  );
}
