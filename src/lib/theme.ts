/** Color tokens. Mirrored as CSS variables in src/app/globals.css; keep both in sync. */
export const theme = {
  paper: "#FBF6EA",
  ink: "#1A1A1A",
  /** Primary buttons and up-move fills. Always paired with ink text. */
  green: "#3DF56B",
  /** Green for text and strokes on paper (readable). */
  greenInk: "#157A36",
  /** Down-move fills and strokes. */
  red: "#E5484D",
  /** Red for text on paper (readable). */
  redInk: "#C2262E",
} as const;
