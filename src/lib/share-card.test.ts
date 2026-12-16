import { describe, expect, it } from "vitest";
import { fitText, wrapText } from "./share-card";

/** Every letter is 10 wide. */
const measure = (text: string) => text.length * 10;

describe("wrapText", () => {
  it("breaks between words so each line fits", () => {
    const lines = wrapText("A retired dentist in Tampa dumped 40 shares", 150, measure);
    expect(lines).toEqual(["A retired", "dentist in", "Tampa dumped 40", "shares"]);
    expect(lines.every((l) => measure(l) <= 150)).toBe(true);
  });
  it("keeps a short line whole", () => expect(wrapText("Hello there", 500, measure)).toEqual(["Hello there"]));
  it("gives a word too long for any line its own", () => expect(wrapText("a Chattanoogaaaaa b", 80, measure)).toEqual(["a", "Chattanoogaaaaa", "b"]));
});

describe("fitText", () => {
  /** Letters half as wide as they are tall. */
  const measureAt = (size: number) => (text: string) => (text.length * size) / 2;
  const fit = (text: string) => fitText(text, { width: 900, height: 450, sizes: [90, 70, 50], lineHeight: 1.2 }, measureAt);

  it("writes a short joke big and a long one smaller, always inside the space", () => {
    expect(fit("Short and sweet").size).toBe(90);
    const long = fit("word ".repeat(30).trim());
    expect(long.size).toBeLessThan(90);
    expect(long.lines.length * long.size * 1.2).toBeLessThanOrEqual(450);
  });
  it("settles for the smallest size when nothing fits", () => expect(fit("word ".repeat(300).trim()).size).toBe(50));
});
