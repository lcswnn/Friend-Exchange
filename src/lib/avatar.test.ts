import { openPeeps } from "@dicebear/collection";
import { describe, expect, it } from "vitest";
import { AVATAR_PARTS, avatarFromSeed, avatarSchema, cyclePart, toDiceBear, type AvatarPart } from "./avatar";

type Schema = { properties: Record<string, { default?: string[]; items?: { enum?: string[] } }> };
const real = (openPeeps.schema as unknown as Schema).properties;
const withoutNone = (part: AvatarPart) => AVATAR_PARTS[part].filter((v) => v !== "none");

describe("AVATAR_PARTS", () => {
  it.each(["head", "face", "facialHair", "accessories"] as const)("%s matches DiceBear's own list", (part) => {
    expect([...withoutNone(part)].sort()).toEqual([...real[part].items!.enum!].sort());
  });
  it.each(["skinColor", "clothingColor", "headContrastColor"] as const)("%s uses DiceBear's palette", (part) => {
    expect([...AVATAR_PARTS[part]].sort()).toEqual([...real[part].default!].sort());
  });
});

describe("avatarFromSeed", () => {
  const seeds = Array.from({ length: 600 }, (_, i) => `SEED${i}`);
  it("is the same every time for one seed", () => expect(avatarFromSeed("JAKE")).toEqual(avatarFromSeed("JAKE")));
  it("varies between seeds", () => {
    expect(new Set(seeds.map((s) => JSON.stringify(avatarFromSeed(s)))).size).toBeGreaterThan(500);
  });
  it("always makes a valid avatar", () => {
    for (const s of seeds) expect(avatarSchema.safeParse(avatarFromSeed(s)).success).toBe(true);
  });
  it("never assigns religious headwear, eye patches, or monster faces by chance", () => {
    for (const s of seeds) {
      const a = avatarFromSeed(s);
      expect(["hijab", "turban", "bear"]).not.toContain(a.head);
      expect(["monster", "cyclops", "angryWithFang"]).not.toContain(a.face);
      expect(a.accessories).not.toBe("eyepatch");
    }
  });
});

describe("cyclePart", () => {
  it("wraps in both directions and changes nothing else", () => {
    const heads = AVATAR_PARTS.head;
    const first = { ...avatarFromSeed("JAKE"), head: heads[0] };
    const last = cyclePart(first, "head", -1);
    expect(last.head).toBe(heads.at(-1));
    expect(cyclePart(last, "head", 1)).toEqual(first);
  });
});

describe("avatarSchema", () => {
  it("rejects unknown values and unknown parts", () => {
    const a = avatarFromSeed("JAKE");
    expect(avatarSchema.safeParse({ ...a, head: "nope" }).success).toBe(false);
    expect(avatarSchema.safeParse({ ...a, skinColor: '"/><script>' }).success).toBe(false);
    expect(avatarSchema.safeParse({ ...a, extra: "x" }).success).toBe(false);
  });
});

describe("toDiceBear", () => {
  it("turns 'none' into zero probability", () => {
    const o = toDiceBear({ ...avatarFromSeed("JAKE"), facialHair: "none", accessories: "glasses" });
    expect(o).toMatchObject({ facialHairProbability: 0, accessoriesProbability: 100, accessories: ["glasses"], maskProbability: 0 });
  });
});
