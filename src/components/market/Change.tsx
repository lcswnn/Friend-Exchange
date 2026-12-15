/** Price change like ▲ 12.4% (green) or ▼ 4.2% (red), in Space Mono. */
export function Change({ pct, className = "" }: { pct: number; className?: string }) {
  const up = pct >= 0;
  return (
    <span className={`font-mono font-bold ${up ? "text-green-ink" : "text-red-ink"} ${className}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
    </span>
  );
}
