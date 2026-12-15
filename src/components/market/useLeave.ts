import { useEffect, useEffectEvent, type RefObject } from "react";

/**
 * While `open`, calls `onLeave` when someone presses or moves focus outside `root`.
 * Losing focus alone doesn't count: iPhones drop it at the start of a tap, before the tap lands on anything inside.
 */
export function useLeave(root: RefObject<HTMLElement | null>, open: boolean, onLeave: () => void) {
  const leave = useEffectEvent((e: Event) => {
    if (!root.current?.contains(e.target as Node)) onLeave();
  });
  useEffect(() => {
    if (!open) return;
    const check = (e: Event) => leave(e);
    document.addEventListener("pointerdown", check);
    document.addEventListener("focusin", check);
    return () => {
      document.removeEventListener("pointerdown", check);
      document.removeEventListener("focusin", check);
    };
  }, [open]);
}
