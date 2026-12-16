import { z } from "zod";

/** Rules for news that don't need the server. The database checks lengths again (supabase/migrations), so keep both in step. */
export const NEWS_MAX = 280;
export const STATEMENT_MAX = 140;
const HEADLINE_MAX = 120;

export const newsSchema = z.object({
  exchange: z.uuid(),
  person: z.uuid(),
  body: z.string().trim().min(1, "Type what happened.").max(NEWS_MAX, `Keep it to ${NEWS_MAX} characters.`),
});

/** The only answer the AI can give. It picks a size and a direction, never a number. */
export const answerSchema = z.object({
  sensitive: z.boolean().describe("True if the post touches any blocked topic"),
  is_news: z.boolean().describe("True if the post says something the person did or that happened to them"),
  category: z.string().describe("Two or three words in snake_case, like fitness_milestone"),
  tier: z.enum(["minor", "solid", "major", "legendary"]),
  direction: z.enum(["up", "down"]),
  headline: z.string().describe("The headline, in capitals, under 90 characters"),
});

export type Verdict =
  | { verdict: "sensitive" | "not_news" | "failed" }
  | ({ verdict: "ok" } & Pick<z.infer<typeof answerSchema>, "category" | "tier" | "direction" | "headline">);

/** Checks the AI's answer against the fixed shape. Anything else counts as no answer. */
export function readVerdict(raw: unknown, ticker: string): Verdict {
  const parsed = answerSchema.safeParse(raw);
  if (!parsed.success) return { verdict: "failed" };
  const { sensitive, is_news, category, tier, direction } = parsed.data;
  if (sensitive) return { verdict: "sensitive" };
  if (!is_news) return { verdict: "not_news" };
  const headline = parsed.data.headline.replace(/\s+/g, " ").trim().replace(/^["“\s]+|["”\s]+$/g, "").toUpperCase();
  const others = (headline.match(/\$[A-Z]+/g) ?? []).filter((t) => t !== `$${ticker}`);
  if (!headline || [...headline].length > HEADLINE_MAX || others.length) return { verdict: "failed" };
  return { verdict: "ok", category: category.slice(0, 40), tier, direction, headline };
}

/** rumor: good news that isn't confirmed. waiting: bad news that isn't confirmed yet. expired: bad news nobody confirmed in time. */
export type NewsState = "rumor" | "waiting" | "confirmed" | "reversed" | "expired";

type Standing = { state: NewsState; open: boolean; confirms: number; caps: number; /** Confirms it takes to count in full, and the fewest caps that undo it. */ needed: number };

/** Where a piece of news stands, in plain words. */
export function newsStatus(news: Standing): string {
  const { open, confirms, caps, needed } = news;
  if (!open || caps === 0) return standing(news);
  // Caps also have to outnumber the confirms.
  const left = Math.max(1, needed - caps, confirms + 1 - caps);
  return `${standing(news)} ${left === 1 ? "1 more cap undoes it" : `${left} more caps undo it`}.`;
}

function standing({ state, open, confirms, needed }: Standing): string {
  if (state === "reversed") return "Called cap, so it was undone.";
  if (state === "confirmed") return `Confirmed by ${confirms === 1 ? "1 friend" : `${confirms} friends`}.`;
  if (state === "expired") return "Never confirmed, so nothing moved.";
  if (!open) return "Never confirmed, so it stays a rumor.";
  const left = Math.max(1, needed - confirms);
  const more = left === 1 ? "1 more friend confirms" : `${left} more friends confirm`;
  return state === "rumor" ? `Rumor. It counts in full once ${more}.` : `Unconfirmed. The price won't move until ${more}.`;
}
