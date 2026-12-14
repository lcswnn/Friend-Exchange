import Link from "next/link";
import type { ReactNode } from "react";
import { theme } from "@/lib/theme";
import { Sketch } from "./Sketch";

type Props = {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
  size?: "md" | "lg";
  seed?: string;
  className?: string;
};

/** A link drawn as a hand-sketched button. Primary = neon green with ink text. */
export function SketchButton({ href, children, variant = "primary", size = "md", seed, className = "" }: Props) {
  const pad = size === "lg" ? "px-8 py-3 text-2xl" : "px-5 py-1.5 text-xl";
  return (
    <Link
      href={href}
      className={`group inline-block rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-ink ${className}`}
    >
      <Sketch
        as="span"
        seed={seed}
        fill={variant === "primary" ? theme.green : undefined}
        fillStyle="solid"
        strokeWidth={variant === "primary" ? 2 : 1.4}
        className={`inline-flex items-center gap-2 whitespace-nowrap text-ink transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:-rotate-1 group-active:translate-y-0 ${pad}`}
      >
        {children}
      </Sketch>
    </Link>
  );
}
