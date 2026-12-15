import { AvatarPortrait } from "@/components/AvatarPortrait";
import type { Stock } from "@/lib/market";

/** A person's avatar at list size. Their name is always written next to it. */
export function Face({ person, size = 48 }: { person: Pick<Stock, "ticker" | "avatar">; size?: number }) {
  return (
    <span className="block shrink-0" style={{ width: size, height: size }}>
      <AvatarPortrait options={person.avatar} seed={`face-${person.ticker}`} size={size} />
    </span>
  );
}
