import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { theme } from "./theme";

describe("contrastRatio", () => {
  it("is 21 for black on white", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
  });
  it("is symmetric", () => {
    expect(contrastRatio(theme.ink, theme.paper)).toBeCloseTo(contrastRatio(theme.paper, theme.ink));
  });
});

describe("theme readability", () => {
  it("ink on paper is at least 7:1", () => {
    expect(contrastRatio(theme.ink, theme.paper)).toBeGreaterThanOrEqual(7);
  });
  it("ink on the green button is at least 4.5:1", () => {
    expect(contrastRatio(theme.ink, theme.green)).toBeGreaterThanOrEqual(4.5);
  });
  it("green text on paper is at least 3:1, the minimum for large or bold text", () => {
    expect(contrastRatio(theme.green, theme.paper)).toBeGreaterThanOrEqual(3);
  });
  it("red text on paper is at least 4.5:1", () => {
    expect(contrastRatio(theme.redInk, theme.paper)).toBeGreaterThanOrEqual(4.5);
  });
});
