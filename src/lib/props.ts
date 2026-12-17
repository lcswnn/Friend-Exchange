import { z } from "zod";
import { priceRules } from "./price-rules";

/** The day's three questions, and what people bet on them. The database picks, locks, scores, and pays (supabase/migrations). */
export type PropSlot = "weather" | "music_tv" | "wildcard";

export type PropQuestion = {
  id: number;
  slot: PropSlot;
  question: string;
  /** Who decides the answer. */
  source: string;
  /** How likely yes was when it went up, 0 to 1. Bets pay by it. */
  chance: number;
  /** void: called off, so bets on it came back. */
  result: "yes" | "no" | "void" | null;
  /** Your side. Null if you didn't pick. */
  mine: boolean | null;
  /** Everyone's sides, once picks lock. */
  picks: { id: string; yes: boolean }[];
};

export type Slip = { /** Chips on each pick. */ stake: number; settled: boolean; legs: number | null; hits: number | null; paid: number | null; /** What it did to your stock, in percent. */ movePct: number | null };

export type PropDay = { day: string; today: boolean; /** Minutes until picks lock. Null once they have. */ locksIn: number | null; slip: Slip | null; questions: PropQuestion[] };

/** How good someone's picks are. */
export type PickRecord = { weekHits: number; week: number; hits: number; total: number; /** Right in a row, up to now. */ streak: number };

export const slotNames: Record<PropSlot, string> = { weather: "Weather", music_tv: "Music and TV", wildcard: "Wildcard" };

export const betSizes = [10, 25, 50, 100];

export const picksSchema = z.object({
  exchange: z.uuid(),
  day: z.iso.date(),
  picks: z.array(z.object({ prop: z.number().int().positive(), yes: z.boolean() })).max(3),
  stake: z.number().int().min(priceRules.betMin).max(priceRules.betMax),
});

/** The chance of one side. */
export const chanceOf = (q: Pick<PropQuestion, "chance">, yes: boolean) => (yes ? q.chance : 1 - q.chance);

/** What a right pick pays for each chip, like 2.2. */
export const odds = (chance: number) => 1 / chance;

/** Chips back for a right pick, counting the bet. The database rounds the same way. */
export const payout = (stake: number, chance: number) => Math.floor(Math.round((stake / chance) * 1e6) / 1e4) / 100;

/** How far bets would move your stock, in percent, if every one hit or every one missed. Only a preview: the database does the real one. */
export function movePreview(chances: number[], stake: number): { hit: number; miss: number } {
  const size = stake / priceRules.betMax;
  const sweep = chances.length === 3 ? priceRules.sweepMove : 0;
  const hit = size * (priceRules.betMove * chances.reduce((sum, c) => sum + odds(c) - 1, 0) + sweep);
  const miss = size * (priceRules.betMove * chances.length + sweep);
  return { hit: Math.min(priceRules.propsDayUp, hit) * 100, miss: -Math.min(priceRules.propsDayDown, miss) * 100 };
}

/** "11 for 15 this week, 4 in a row". Null for someone who hasn't had a pick settle. */
export function recordText({ weekHits, week, hits, total, streak }: PickRecord): string | null {
  if (total === 0) return null;
  const record = week > 0 ? `${weekHits} for ${week} this week` : `${hits} for ${total} so far`;
  return streak >= 2 ? `${record}, ${streak} in a row` : record;
}

/** 75 → "1h 15m" */
export function timeLeft(minutes: number): string {
  const whole = Math.max(1, Math.ceil(minutes));
  const [days, hours, mins] = [Math.floor(whole / 1440), Math.floor((whole % 1440) / 60), whole % 60];
  if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours) return mins ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

/** 8 → "8am", 20 → "8pm" */
export const hourText = (hour: number) => `${hour % 12 || 12}${hour % 24 < 12 ? "am" : "pm"}`;
