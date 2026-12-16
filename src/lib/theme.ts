/** Color tokens. Mirrored as CSS variables in src/app/globals.css; keep both in sync. */
export const theme = {
  paper: "#FBF6EA",
  ink: "#1A1A1A",
  /** The only green: buttons, highlights, up moves, and green text. Text on top of it is ink.
   *  Any lighter and green text is too pale on paper; much darker and ink is hard to read on it. */
  green: "#22A347",
  /** Down-move fills and strokes. */
  red: "#E5484D",
  /** Red for text on paper (readable). */
  redInk: "#C2262E",
} as const;
