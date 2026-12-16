import { LOGO, logoStreak } from "./logo-streak";
import { Paths } from "./Paths";

/** The site name on its green highlighter streak. Takes the text size around it. */
export function Logo() {
  return (
    <span className="logo">
      <svg aria-hidden viewBox={`0 ${LOGO.top} ${LOGO.width} ${LOGO.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible">
        <Paths paths={logoStreak} />
      </svg>
      Mutuals
    </span>
  );
}
