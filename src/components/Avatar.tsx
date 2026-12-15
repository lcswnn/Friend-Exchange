import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";

/** DiceBear Open Peeps avatar seeded by the ticker. Rendered on the server; no API calls. */
export function Avatar({ seed, size = 64, className = "" }: { seed: string; size?: number; className?: string }) {
  const uri = createAvatar(openPeeps, { seed, size }).toDataUri();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={uri} width={size} height={size} alt="" className={className} />
  );
}
