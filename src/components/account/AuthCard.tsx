import type { ReactNode } from "react";
import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";

/** The drawn card every account page sits in. */
export function AuthCard({ title, intro, seed, children }: { title: string; intro?: ReactNode; seed: string; children?: ReactNode }) {
  return (
    <Sketch seed={`card-${seed}`} fill={theme.paper} className="w-full max-w-md px-5 py-8 sm:px-8">
      <h1 className="text-center text-4xl">
        <Sketch as="span" shape="highlight" seed={`title-${seed}`} fill={theme.green} roughness={2} className="inline-block px-1">
          {title}
        </Sketch>
      </h1>
      {intro && <p className="mt-4 text-center text-xl leading-snug wrap-break-word">{intro}</p>}
      {children && <div className="mt-6">{children}</div>}
    </Sketch>
  );
}

/** A message about the whole form, such as a wrong password. Announced to screen readers. */
export function FormMessage({ error, notice }: { error?: string; notice?: string }) {
  return (
    <p aria-live="polite" className={`text-center text-lg leading-snug empty:hidden ${error ? "text-red-ink" : "text-green-ink"}`}>
      {error ?? notice}
    </p>
  );
}

export const textLink = "underline underline-offset-4 outline-offset-4 focus-visible:outline-2 focus-visible:outline-ink";
