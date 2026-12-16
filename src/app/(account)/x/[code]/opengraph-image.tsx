import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { InvitePicture } from "@/components/account/InvitePicture";
import { inviteCodeSchema } from "@/lib/exchange-rules";
import { loadTeaser } from "@/lib/load-market";

export const alt = "An invite to Mutuals, the stock market where your friends are the stocks";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const [hand, mono] = await Promise.all([font("PatrickHand-Regular.ttf"), font("SpaceMono-Bold.ttf")]);

/** The picture chat apps show under an invite link. A wrong link gets the plain version, so it gives nothing away. */
export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const code = inviteCodeSchema.safeParse((await params).code);
  const teaser = code.success ? await loadTeaser(code.data) : null;
  return new ImageResponse(<InvitePicture {...size} teaser={teaser} />, {
    ...size,
    fonts: [
      { name: "Patrick Hand", data: hand, weight: 400, style: "normal" },
      { name: "Space Mono", data: mono, weight: 700, style: "normal" },
    ],
    // Prices move, so nobody should keep it for long. Five minutes still means a busy chat costs us one drawing.
    headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
