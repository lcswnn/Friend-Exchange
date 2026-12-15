"use client";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { theme } from "@/lib/theme";
import { Sketch } from "./Sketch";

type Props = {
  label: string;
  name: string;
  error?: string;
  /** Shown under the field when there's no error. */
  hint?: ReactNode;
  /** Fixed text in front of the input, like the $ before a ticker. */
  prefix?: string;
  /** Space Mono, for tickers and codes. */
  mono?: boolean;
} & Omit<ComponentProps<"input">, "prefix" | "name">;

/** A labelled text input in a hand-drawn box. Password fields get a show/hide button. */
export function SketchField({ label, name, error, hint, prefix, mono, type = "text", className = "", ...input }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  return (
    <div className="w-full text-left">
      <label htmlFor={id} className="mb-1 block text-xl">
        {label}
      </label>
      <Sketch
        seed={`field-${name}`}
        fill="#FFFFFF"
        stroke={error ? theme.redInk : undefined}
        className="flex items-center rounded-md outline-offset-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ink"
      >
        {prefix && (
          <span aria-hidden className="pl-4 font-mono text-xl font-bold">
            {prefix}
          </span>
        )}
        <input
          id={id}
          name={name}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          className={`min-w-0 flex-1 bg-transparent py-3 pr-4 text-xl outline-none ${prefix ? "pl-1" : "pl-4"} ${mono ? "font-mono font-bold" : ""} ${className}`}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? "Hide password" : "Show password"}
            className="cursor-pointer rounded px-4 py-3 text-lg underline-offset-4 outline-offset-[-4px] hover:underline focus-visible:outline-2 focus-visible:outline-ink"
          >
            {shown ? "Hide" : "Show"}
          </button>
        )}
      </Sketch>
      <p id={`${id}-note`} aria-live="polite" className={`mt-1 min-h-6 text-lg leading-6 ${error ? "text-red-ink" : ""}`}>
        {error ?? hint}
      </p>
    </div>
  );
}
