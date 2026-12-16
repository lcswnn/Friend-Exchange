import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";
import { useId } from "react";
import { Paths } from "@/components/sketch/Paths";
import { sketchPaths } from "@/components/sketch/rough";
import { toDiceBear, type AvatarOptions } from "@/lib/avatar";

/** Drawn at half scale with DiceBear's square crop off, so big hair and the shoulders aren't cut flat. */
export const uncropped = { scale: 50, clip: false };
/** The part of that picture the circle shows, as fractions of its width: from just above the tallest hair to mid-shirt. */
export const AVATAR_FRAME = { centerX: 0.53, top: 0.2, diameter: 0.62 };

/** The whole drawing as an image address. A fixed size is only needed for drawing it onto a canvas. */
export const avatarPicture = (options: AvatarOptions, size?: number) => createAvatar(openPeeps, { ...toDiceBear(options), ...uncropped, size }).toDataUri();

/** A large avatar in a hand-drawn circle. The picture is cut along the drawn line, so the shoulders meet it. */
export function AvatarPortrait({ options, seed, size = 240 }: { options: AvatarOptions; seed: string; size?: number }) {
  const clipId = useId();
  const paths = sketchPaths("circle", size, size, seed, { fill: "#FFFFFF", fillStyle: "solid" });
  const inside = paths.filter((p) => p.stroke === "none");
  const line = paths.filter((p) => p.stroke !== "none");
  const picture = size / AVATAR_FRAME.diameter;
  return (
    <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="h-auto max-w-full overflow-visible">
      <clipPath id={clipId}>
        {inside.map((p, i) => (
          <path key={i} d={p.d} />
        ))}
      </clipPath>
      <Paths paths={inside} />
      <g clipPath={`url(#${clipId})`}>
        <image
          href={avatarPicture(options)}
          x={size / 2 - picture * AVATAR_FRAME.centerX}
          y={-picture * AVATAR_FRAME.top}
          width={picture}
          height={picture}
        />
      </g>
      <Paths paths={line} />
    </svg>
  );
}
