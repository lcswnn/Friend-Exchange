"use client";
import Link from "next/link";
import { textLink } from "@/components/account/AuthCard";
import { chips } from "@/lib/market";
import { priceRules } from "@/lib/price-rules";
import { useMarket } from "./MarketProvider";

/** One line telling a new player what to do next. Gone once they've backed someone. */
export function NextStep() {
  const { exchange, me, view } = useMarket();
  const friend = exchange.members.find((s) => s.id !== me && s.listed);
  const traded = exchange.holdings.length > 0 || exchange.feed.some((item) => item.kind === "trade" && item.who === me);
  if (exchange.members.length > 1 && (traded || !friend)) return null;
  return (
    <p className="mb-8 text-xl leading-snug">
      <strong className="font-normal underline decoration-green decoration-4 underline-offset-2">{friend ? "Back your first friend." : "It's just you so far."}</strong>{" "}
      {friend ? (
        <>
          You have {chips(priceRules.startChips)} chips. When more people back someone, their price goes up.{" "}
          <button type="button" onClick={() => view(friend.id)} className={`cursor-pointer ${textLink}`}>
            Start with {friend.name}
          </button>
        </>
      ) : (
        <Link href="/exchange" className={textLink}>
          Invite your friends
        </Link>
      )}
    </p>
  );
}
