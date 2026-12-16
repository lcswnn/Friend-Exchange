import { describe, expect, it } from "vitest";
import { topMover } from "./teaser";

const member = (ticker: string, changePct: number) => ({ ticker, changePct });

describe("topMover", () => {
  it("picks whoever moved the most today, up or down", () => {
    expect(topMover([member("JAKE", 12), member("MAYA", -34), member("THEO", 3)])?.ticker).toBe("MAYA");
    expect(topMover([member("JAKE", 12), member("MAYA", -4)])?.ticker).toBe("JAKE");
  });

  it("picks nobody when prices have only done their small daily wobble", () => {
    expect(topMover([member("JAKE", 0.99), member("MAYA", -0.5)])).toBeNull();
    expect(topMover([member("JAKE", 1)])?.ticker).toBe("JAKE");
  });

  it("picks nobody when nobody is listed", () => expect(topMover([])).toBeNull());
});
