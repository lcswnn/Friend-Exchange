import { theme } from "@/lib/theme";
import { Sketch } from "./Sketch";

/*
 * Hover and keyboard-focus effects for links and buttons.
 * Both need a `group` ancestor and a `relative isolate` parent.
 */

/** Green highlighter streak that swipes in left to right. Multiply keeps ink outlines visible through the marker. */
export function HoverHighlight({ seed }: { seed?: string }) {
  return (
    <Sketch
      as="span"
      aria-hidden
      shape="highlight"
      seed={seed}
      fill={theme.green}
      roughness={2}
      className="pointer-events-none absolute inset-0 -z-10 mix-blend-multiply transition-[clip-path] duration-200 ease-out [clip-path:inset(-10%_110%_-10%_-10%)] group-hover:[clip-path:inset(-10%)] group-focus-visible:[clip-path:inset(-10%)] motion-reduce:transition-none"
    />
  );
}

/** Ink "pop" marks that burst from the corners, for buttons that are already green. The button itself stays put. */
export function HoverBurst({ seed }: { seed?: string }) {
  return (
    <Sketch
      as="span"
      aria-hidden
      shape="burst"
      seed={seed}
      strokeWidth={2.2}
      roughness={0.8}
      className="pointer-events-none absolute inset-0 -z-10 scale-90 opacity-0 transition duration-150 ease-out group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
    />
  );
}
