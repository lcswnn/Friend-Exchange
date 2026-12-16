/** Splits text into lines that fit. `measure` gives a piece of text's width. A single word that's too long gets its own line. */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && measure(longer) <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

type Space = { width: number; height: number; /** Biggest first. */ sizes: number[]; lineHeight: number };

/** The biggest text size whose lines fit in a space, or the smallest if none do. */
export function fitText(text: string, { width, height, sizes, lineHeight }: Space, measureAt: (size: number) => (text: string) => number): { size: number; lines: string[] } {
  const tries = sizes.map((size) => ({ size, lines: wrapText(text, width, measureAt(size)) }));
  return tries.find(({ size, lines }) => lines.length * size * lineHeight <= height) ?? tries[tries.length - 1];
}
