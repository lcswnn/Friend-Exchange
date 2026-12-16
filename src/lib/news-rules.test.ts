import { describe, expect, it } from "vitest";
import { newsStatus, readVerdict } from "./news-rules";

const answer = { sensitive: false, is_news: true, category: "fitness_milestone", tier: "major", direction: "up", headline: "$JAKE SURGES AFTER HALF MARATHON" };

describe("reading the AI's answer", () => {
  it("passes good news through", () => {
    expect(readVerdict(answer, "JAKE")).toEqual({ verdict: "ok", category: "fitness_milestone", tier: "major", direction: "up", headline: "$JAKE SURGES AFTER HALF MARATHON" });
  });
  it("puts headlines in capitals on one line", () => {
    expect(readVerdict({ ...answer, headline: ' "$Jake surges\n after race" ' }, "JAKE")).toMatchObject({ headline: "$JAKE SURGES AFTER RACE" });
  });
  it("turns down blocked topics and things that aren't news", () => {
    expect(readVerdict({ ...answer, sensitive: true }, "JAKE")).toEqual({ verdict: "sensitive" });
    expect(readVerdict({ ...answer, is_news: false }, "JAKE")).toEqual({ verdict: "not_news" });
    expect(readVerdict({ ...answer, is_news: false, sensitive: true }, "JAKE")).toEqual({ verdict: "sensitive" });
  });
  it("rejects anything off the fixed shape", () => {
    for (const bad of [null, "up", {}, { ...answer, tier: "galactic" }, { ...answer, direction: "sideways" }, { ...answer, headline: "" }, { ...answer, headline: "A".repeat(121) }])
      expect(readVerdict(bad, "JAKE")).toEqual({ verdict: "failed" });
  });
  it("rejects a headline that drags in someone else's ticker", () => {
    expect(readVerdict({ ...answer, headline: "$JAKE BEATS $MAYA" }, "JAKE")).toEqual({ verdict: "failed" });
  });
});

describe("where news stands, in plain words", () => {
  const item = { state: "rumor", open: true, confirms: 0, needed: 2 } as const;
  it("says how many more confirms it takes", () => {
    expect(newsStatus(item)).toBe("Rumor. It counts in full once 2 more friends confirm.");
    expect(newsStatus({ ...item, confirms: 1 })).toBe("Rumor. It counts in full once 1 more friend confirms.");
    expect(newsStatus({ ...item, state: "waiting" })).toBe("Unconfirmed. The price won't move until 2 more friends confirm.");
  });
  it("says how it ended", () => {
    expect(newsStatus({ ...item, open: false })).toBe("Never confirmed, so it stays a rumor.");
    expect(newsStatus({ ...item, state: "expired", open: false })).toBe("Never confirmed, so nothing moved.");
    expect(newsStatus({ ...item, state: "confirmed", confirms: 2 })).toBe("Confirmed by 2 friends.");
    expect(newsStatus({ ...item, state: "confirmed", confirms: 1 })).toBe("Confirmed by 1 friend.");
    expect(newsStatus({ ...item, state: "reversed", open: false })).toBe("Called cap, so it was undone.");
  });
});
