import { z } from "zod";
import { seedFromString } from "./seed";

/** Every choice for each part of an Open Peeps avatar. A test keeps these in step with DiceBear. */
export const AVATAR_PARTS = {
  head: [
    "short1", "short2", "short3", "short4", "short5", "pomp", "flatTop", "flatTopLong", "mohawk", "mohawk2",
    "shaved1", "shaved2", "shaved3", "noHair1", "noHair2", "noHair3",
    "medium1", "medium2", "medium3", "mediumBangs", "mediumBangs2", "mediumBangs3", "mediumStraight", "bangs", "bangs2",
    "long", "longBangs", "longCurly", "longAfro", "bun", "bun2", "buns",
    "afro", "bantuKnots", "cornrows", "cornrows2", "dreads1", "dreads2", "twists", "twists2",
    "grayShort", "grayMedium", "grayBun", "hatBeanie", "hatHip", "hijab", "turban", "bear",
  ],
  face: [
    "smile", "smileBig", "smileLOL", "smileTeethGap", "lovingGrin1", "lovingGrin2", "cheeky", "cute", "calm", "eyesClosed",
    "eatingHappy", "awe", "explaining", "driven", "serious", "solemn", "blank", "contempt", "suspicious", "concerned",
    "concernedFear", "fear", "hectic", "tired", "old", "rage", "veryAngry", "angryWithFang", "cyclops", "monster",
  ],
  facialHair: [
    "none", "chin", "goatee1", "goatee2", "full", "full2", "full3", "full4",
    "moustache1", "moustache2", "moustache3", "moustache4", "moustache5", "moustache6", "moustache7", "moustache8", "moustache9",
  ],
  accessories: ["none", "glasses", "glasses2", "glasses3", "glasses4", "glasses5", "sunglasses", "sunglasses2", "eyepatch"],
  skinColor: ["ffdbb4", "edb98a", "d08b5b", "ae5d29", "694d3d"],
  clothingColor: ["78e185", "9ddadb", "8fa7df", "e279c7", "e78276", "ffcf77", "fdea6b"],
  headContrastColor: ["2c1b18", "4a312c", "724133", "a55728", "b58143", "c93305", "d6b370", "ecdcbf", "e8e1e1", "f59797"],
} as const;

export type AvatarPart = keyof typeof AVATAR_PARTS;

/** The saved form of an avatar. Strict, so anything we didn't offer is rejected. */
export const avatarSchema = z.strictObject({
  head: z.enum(AVATAR_PARTS.head),
  face: z.enum(AVATAR_PARTS.face),
  facialHair: z.enum(AVATAR_PARTS.facialHair),
  accessories: z.enum(AVATAR_PARTS.accessories),
  skinColor: z.enum(AVATAR_PARTS.skinColor),
  clothingColor: z.enum(AVATAR_PARTS.clothingColor),
  headContrastColor: z.enum(AVATAR_PARTS.headContrastColor),
});

export type AvatarOptions = z.infer<typeof avatarSchema>;

/** People can choose these, but a random avatar never picks them for someone. */
const neverRandom: readonly string[] = ["hijab", "turban", "bear", "monster", "cyclops", "angryWithFang", "eyepatch", "none"];

/** The avatar a ticker (or ticker plus reroll count) starts with. Same seed, same avatar. */
export function avatarFromSeed(seed: string): AvatarOptions {
  const roll = (key: string) => seedFromString(`${seed}:${key}`);
  const pick = <P extends AvatarPart>(part: P) => {
    const from = AVATAR_PARTS[part].filter((v) => !neverRandom.includes(v));
    return from[roll(part) % from.length];
  };
  const chance = (part: AvatarPart, percent: number) => roll(`${part}?`) % 100 < percent;
  return avatarSchema.parse({
    head: pick("head"),
    face: pick("face"),
    facialHair: chance("facialHair", 10) ? pick("facialHair") : "none",
    accessories: chance("accessories", 20) ? pick("accessories") : "none",
    skinColor: pick("skinColor"),
    clothingColor: pick("clothingColor"),
    headContrastColor: pick("headContrastColor"),
  });
}

/** The next (1) or previous (-1) choice for one part, wrapping at the ends. */
export function cyclePart(avatar: AvatarOptions, part: AvatarPart, step: 1 | -1): AvatarOptions {
  const all: readonly string[] = AVATAR_PARTS[part];
  const next = all[(all.indexOf(avatar[part]) + step + all.length) % all.length];
  return { ...avatar, [part]: next } as AvatarOptions;
}

/** Our saved options in the shape DiceBear expects. */
export function toDiceBear(a: AvatarOptions) {
  return {
    head: [a.head],
    face: [a.face],
    facialHair: a.facialHair === "none" ? [] : [a.facialHair],
    facialHairProbability: a.facialHair === "none" ? 0 : 100,
    accessories: a.accessories === "none" ? [] : [a.accessories],
    accessoriesProbability: a.accessories === "none" ? 0 : 100,
    maskProbability: 0,
    skinColor: [a.skinColor],
    clothingColor: [a.clothingColor],
    headContrastColor: [a.headContrastColor],
  };
}
