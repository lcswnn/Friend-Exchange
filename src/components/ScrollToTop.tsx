"use client";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Starts every newly opened page at the very top. On its own, Next keeps the old scroll position when the new page's
 * content is already partly on screen, which left our header hidden under the iPhone's status bar.
 * Going back or forward still returns to where you were, and links to a #section still go there.
 */
export function ScrollToTop() {
  const path = usePathname();
  const shown = useRef(path);
  const returningTo = useRef<string | null>(null);

  useEffect(() => {
    const remember = () => {
      returningTo.current = window.location.pathname;
    };
    window.addEventListener("popstate", remember);
    return () => window.removeEventListener("popstate", remember);
  }, []);

  useLayoutEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    const returning = returningTo.current === path;
    returningTo.current = null;
    if (!returning && !window.location.hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);

  return null;
}
