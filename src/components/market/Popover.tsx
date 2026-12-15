"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { HoverHighlight } from "@/components/sketch/HoverHighlight";
import { Sketch } from "@/components/sketch/Sketch";
import { theme } from "@/lib/theme";

type Props = {
  label: string;
  button: ReactNode;
  seed: string;
  /** Draws the button as a white pill. */
  pill?: boolean;
  onOpen?: () => void;
  children: (close: () => void) => ReactNode;
};

/**
 * A button that opens a small drawn panel under it. Closes on Escape, or on a click or focus outside.
 * On phones the panel lines up with the right edge of its nearest `relative` ancestor, so it stays on screen.
 */
export function Popover({ label, button, seed, pill, onOpen, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="shrink-0 sm:relative">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        className={`group relative isolate flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 text-xl focus-visible:outline-2 focus-visible:outline-ink ${pill ? "rounded-full outline-offset-2" : "rounded-md px-1"}`}
      >
        {pill ? (
          <Sketch as="span" shape="pill" seed={`${seed}-pill`} fill="#FFFFFF" roughness={0.9} className="flex items-center gap-2 px-4 py-2 whitespace-nowrap">
            <HoverHighlight seed={`${seed}-hover`} />
            {button}
          </Sketch>
        ) : (
          <>
            <HoverHighlight seed={`${seed}-hover`} />
            {button}
          </>
        )}
      </button>
      {open && (
        <div id={id} className="absolute top-full right-0 z-50 mt-2 w-max max-w-[calc(100vw-2rem)]">
          <Sketch seed={seed} fill={theme.paper} className="p-3">
            {children(() => setOpen(false))}
          </Sketch>
        </div>
      )}
    </div>
  );
}
