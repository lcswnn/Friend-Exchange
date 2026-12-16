import { describe, expect, it } from "vitest";
import { FIRST_WAIT_MS, LONGEST_WAIT_MS, nextWait, spread } from "./live";

describe("how often an open page looks for changes", () => {
  it("looks less often while nothing changes, up to a minute apart", () => {
    let wait = FIRST_WAIT_MS;
    const waits = Array.from({ length: 4 }, () => (wait = nextWait(wait, false)));
    expect(waits).toEqual([30_000, 60_000, 60_000, 60_000]);
    expect(LONGEST_WAIT_MS).toBe(60_000);
  });

  it("goes back to looking often as soon as something changes", () => {
    expect(nextWait(LONGEST_WAIT_MS, true)).toBe(15_000);
  });

  it("spreads pages out so they don't all ask at once", () => {
    expect(spread(10_000, 0)).toBe(8_000);
    expect(spread(10_000, 0.5)).toBe(10_000);
    expect(spread(10_000, 1)).toBe(12_000);
  });
});
