import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { theme } from "@/lib/theme";
import { HoverBurst, HoverHighlight } from "./HoverHighlight";
import { Sketch } from "./Sketch";

type Look = {
  children: ReactNode;
  variant?: "primary" | "ghost";
  /** "fit" takes its size from the text around it. */
  size?: "md" | "lg" | "fit";
  seed?: string;
};

const shell = "group inline-block rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-ink";

/** Primary = neon green, with pop marks on hover. Ghost = outline only, with a highlighter streak on hover. */
function Face({ children, variant = "primary", size = "md", seed }: Look) {
  const pad = { md: "px-5 py-1.5 text-xl", lg: "px-8 py-3 text-2xl", fit: "px-[1.2em] py-[0.45em]" }[size];
  const primary = variant === "primary";
  const hoverSeed = seed && `${seed}-hover`;
  return (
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
  );
}

/** A link drawn as a hand-sketched button. */
export function SketchButton({ href, className = "", ...look }: Look & { href: string; className?: string }) {
  return (
    <Link href={href} className={`${shell} ${className}`}>
      <Face {...look} />
    </Link>
  );
}

/** A real button (submits or runs something) with the same drawn look. */
export function ActionButton({
  children,
  variant,
  size,
  seed,
  className = "",
  type = "button",
  ...rest
}: Look & Omit<ComponentProps<"button">, keyof Look>) {
  return (
    <button
      type={type}
      className={`${shell} cursor-pointer disabled:pointer-events-none disabled:opacity-60 ${className}`}
      {...rest}
    >
      <Face variant={variant} size={size} seed={seed}>
        {children}
      </Face>
    </button>
  );
}
