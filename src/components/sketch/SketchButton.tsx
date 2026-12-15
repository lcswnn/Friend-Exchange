import Link from "next/link";
import type { ReactNode } from "react";
import { theme } from "@/lib/theme";
import { HoverBurst, HoverHighlight } from "./HoverHighlight";
import { Sketch } from "./Sketch";

type Props = {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
  size?: "md" | "lg";
  seed?: string;
  className?: string;
};

/** A link drawn as a hand-sketched button. Primary = neon green, with pop marks on hover. Ghost = outline only, with a highlighter streak on hover. */
export function SketchButton({ href, children, variant = "primary", size = "md", seed, className = "" }: Props) {
  const pad = size === "lg" ? "px-8 py-3 text-2xl" : "px-5 py-1.5 text-xl";
  const primary = variant === "primary";
  const hoverSeed = seed && `${seed}-hover`;
  return (
    <Link
      href={href}
      className={`group inline-block rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-ink ${className}`}
    >
      <Sketch
        as="span"
        seed={seed}
        fill={primary ? theme.green : undefined}
        fillStyle="solid"
        strokeWidth={primary ? 2 : 1.4}
        className={`inline-flex items-center gap-2 whitespace-nowrap text-ink ${pad}`}
      >
        {primary ? <HoverBurst seed={hoverSeed} /> : <HoverHighlight seed={hoverSeed} />}
        {children}
      </Sketch>
    </Link>
  );
}
