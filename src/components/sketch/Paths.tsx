import type { PathInfo } from "roughjs/bin/core";

/** Renders Rough.js PathInfo[] as SVG paths. */
export function Paths({ paths }: { paths: PathInfo[] }) {
  return (
    <>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth}
          fill={p.fill ?? "none"}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </>
  );
}
