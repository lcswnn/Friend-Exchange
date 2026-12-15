import { theme } from "@/lib/theme";
import { Sketch } from "./Sketch";

/*
 * Hover and keyboard-focus effects for links and buttons.
 * Both need a `group` ancestor and a `relative isolate` parent.
 */

/**
 * Green highlighter streak that swipes in left to right. Multiply keeps ink outlines visible through the marker.
 * The streak runs a little past the button, so the clipped wrapper is wider than it: Safari only repaints the
 * clipped element's own box, and leaves any ink outside it on the page after the streak hides.
 */
export function HoverHighlight({ seed }: { seed?: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-y-0 -inset-x-3 -z-10 mix-blend-multiply transition-[clip-path] duration-200 ease-out [clip-path:inset(0_100%_0_0)] group-hover:[clip-path:inset(0)] group-focus-visible:[clip-path:inset(0)] motion-reduce:transition-none"
    >
      <Sketch as="span" shape="highlight" seed={seed} fill={theme.green} roughness={2} className="absolute inset-y-0 inset-x-3" />
    </span>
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
