import { describe, expect, it } from "vitest";
import { seedFromString } from "./seed";

describe("seedFromString", () => {
  it("is deterministic", () => {
    expect(seedFromString("JAKE")).toBe(seedFromString("JAKE"));
  });
  it("differs for different strings", () => {
    expect(seedFromString("JAKE")).not.toBe(seedFromString("MAYA"));
  });
  it("is a positive 31-bit integer", () => {
    for (const s of ["", "a", "JAKE", "nav-bottom-edge"]) {
      const n = seedFromString(s);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(0x7fffffff);
    }
  });
});
