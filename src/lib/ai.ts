import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { hasSecretKey } from "./supabase/admin";

const MODEL = "claude-haiku-5-5";

/** Needs an Anthropic key to ask, and Supabase's secret key to save the answer. Without both, news and trade reasons stay hidden. */
export const aiIsOn = () => Boolean(process.env.ANTHROPIC_API_KEY) && hasSecretKey();

/** What never goes on the exchange, for anything written about someone. */
export const BLOCKED = `Blocked topics:
- health, illness, injury, medication, mental health, pregnancy, drinking or drug problems
- breakups, divorces, cheating, or anyone's love life going badly
- bodies, looks, weight, or anything sexual
- money trouble, debt, salaries, or wealth
- losing a job, being fired, or failing to get one
- race, ethnicity, nationality, religion, gender identity, sexual orientation, or disability
- death, violence, crime, or self-harm
- private information such as addresses, phone numbers, or passwords
- insults about who someone is, instead of something they did`;

/** Asks the AI for an answer in a fixed shape. Null if it didn't give one, or took too long. */
export async function ask<T extends z.ZodType>(system: string, about: object, shape: T, patience: { timeout: number; maxRetries: number }): Promise<z.infer<T> | "refused" | null> {
  const client = new Anthropic(patience);
  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 2_000,
      system,
      messages: [{ role: "user", content: JSON.stringify(about) }],
      output_config: { effort: "low", format: zodOutputFormat(shape) },
    });
    if (response.stop_reason === "refusal") return "refused";
    return response.parsed_output;
  } catch (error) {
    // Never log what the person wrote.
    console.error(`[ai] ${error instanceof Anthropic.APIError ? `${error.status ?? "no connection"} ${error.name}` : "unreadable answer"}`);
    return null;
  }
}
