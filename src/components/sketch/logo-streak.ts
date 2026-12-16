import { theme } from "@/lib/theme";
import { sketchPaths } from "./rough";

/** The box around the word. The streak is stretched with it, never redrawn. `top` is how far down the streak's drawing the box starts. */
export const LOGO = { width: 120, height: 36, top: 13 };

/** The one green streak behind the logo, tall enough to leave some green above and below the word. Drawn once, so it's the same everywhere the logo appears. */
export const logoStreak = sketchPaths("highlight", LOGO.width, 60, "mutuals-logo", { fill: theme.green, roughness: 2 });
