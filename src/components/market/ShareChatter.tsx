"use client";
import { useState } from "react";
import type { Stock } from "@/lib/market";
import { drawChatterCard } from "./chatter-card";

/** Sends a piece of Street chatter to a group chat as a picture. Where the browser can't share pictures, it saves one instead. */
export function ShareChatter({ person, text, changePct }: { person: Stock; text: string; changePct: number }) {
  const [said, setSaid] = useState("");

  async function share() {
    setSaid("");
    try {
      const blob = await drawChatterCard(person, text, changePct);
      const file = new File([blob], `${person.ticker.toLowerCase()}-street-chatter.png`, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      setSaid("Picture saved");
    } catch (error) {
      // Closing the share menu isn't a problem worth mentioning.
      if ((error as Error).name !== "AbortError") setSaid("That didn't work. Try again.");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={share}
        aria-label={`Share this Street chatter about $${person.ticker}`}
        className="relative cursor-pointer rounded underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:outline-2 focus-visible:outline-ink"
      >
        Share
      </button>
      <span role="status" className={said ? "ml-3" : ""}>
        {said}
      </span>
    </>
  );
}
