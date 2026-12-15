import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";
import { toDiceBear, type AvatarOptions } from "@/lib/avatar";

type Props = { size?: number; className?: string } & (
  | { options: AvatarOptions; seed?: never }
  /** DiceBear's own pick for a name. For made-up people on the landing page; real accounts have saved options. */
  | { seed: string; options?: never }
);

/** DiceBear Open Peeps avatar. Drawn locally; no API calls. */
export function Avatar({ seed, options, size = 64, className = "" }: Props) {
  const uri = createAvatar(openPeeps, { size, ...(options ? toDiceBear(options) : { seed }) }).toDataUri();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={uri} width={size} height={size} alt="" className={className} />
  );
}
