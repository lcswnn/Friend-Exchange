import { Sketch } from "@/components/sketch/Sketch";
import type { Stock } from "@/lib/market";
import { recordText } from "@/lib/props";
import { theme } from "@/lib/theme";

/** How someone finished last season, worn until this one ends. */
export function SeasonBadge({ badge, className = "" }: { badge: Stock["badge"]; className?: string }) {
  if (!badge) return null;
  const first = badge === "first";
  return (
    <Sketch as="span" seed={`season-${badge}`} fill={first ? theme.green : theme.red} strokeWidth={1.2} roughness={0.8} className={`inline-block px-2 text-base leading-snug whitespace-nowrap ${className}`}>
      {first ? "Last week's champ" : "Official bag holder"}
    </Sketch>
  );
}

/** How someone's props have gone, so you can tell who's a good bet. */
export function Record({ stock, className = "" }: { stock: Stock; className?: string }) {
  const text = recordText(stock.record);
  return text && <span className={className}>Props: {text}</span>;
}
