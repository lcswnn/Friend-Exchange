import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";
import type { PathInfo } from "roughjs/bin/core";
import { AVATAR_FRAME, uncropped } from "@/components/AvatarPortrait";
import { LOGO, logoStreak } from "@/components/sketch/logo-streak";
import { roughPath, sketchPaths } from "@/components/sketch/rough";
import { toDiceBear } from "@/lib/avatar";
import { topMover, type Teaser, type TeaserMember } from "@/lib/teaser";
import { theme } from "@/lib/theme";

const EDGE = 78;
const MAX_FACES = 5;
const mono = { fontFamily: "Space Mono", fontWeight: 700 } as const;

/**
 * An invite link's preview: the day's top mover, or everyone's faces when nobody has moved much.
 * Drawn by next/og, which only knows flexbox and inline styles, and takes drawings as image addresses.
 */
export function InvitePicture({ teaser, width, height }: { teaser: Teaser | null; width: number; height: number }) {
  const mover = teaser && topMover(teaser.members);
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: `62px ${EDGE}px 56px`, color: theme.ink, fontFamily: "Patrick Hand" }}>
      <Drawing svg={paper(width, height)} width={width} height={height} style={{ position: "absolute", top: 0, left: 0 }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
        <div style={{ display: "block", maxWidth: 760, fontSize: 58, lineClamp: 1 }}>{teaser?.name ?? "You're invited"}</div>
        <Logo />
      </div>
      <div style={{ display: "flex", flexGrow: 1, alignItems: "center", justifyContent: "center", width: "100%" }}>
        {mover ? <Mover member={mover} /> : teaser?.members.length ? <Faces members={teaser.members} /> : <div style={{ fontSize: 96 }}>Your friends are the stocks</div>}
      </div>
      <div style={{ display: "flex", justifyContent: "center", width: "100%", fontSize: 46 }}>Back your friends with play chips. Claim your ticker!</div>
    </div>
  );
}

function Mover({ member: { ticker, avatar, changePct } }: { member: TeaserMember }) {
  const up = changePct >= 0;
  const color = up ? theme.green : theme.redInk;
  const [tip, base] = up ? [6, 82] : [82, 6];
  const arrow = roughPath(`M6,${base} L50,${tip} L94,${base} Z`, "invite-arrow", { stroke: color, fill: color, fillStyle: "solid", strokeWidth: 4 });
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <Face ticker={ticker} avatar={avatar} size={330} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 54 }}>
        <div style={{ ...mono, fontSize: 132, lineHeight: 1.1 }}>{`$${ticker}`}</div>
        <div style={{ display: "flex", alignItems: "center" }}>
          <Drawing svg={svg(100, 90, draw(arrow))} width={100} height={90} />
          <div style={{ ...mono, marginLeft: 20, fontSize: 112, lineHeight: 1.1, color }}>{`${Math.abs(changePct).toFixed(Math.abs(changePct) < 100 ? 1 : 0)}%`}</div>
          <div style={{ marginLeft: 26, fontSize: 64 }}>today</div>
        </div>
      </div>
    </div>
  );
}

function Faces({ members }: { members: TeaserMember[] }) {
  const extra = members.length - MAX_FACES;
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      {members.slice(0, MAX_FACES).map(({ ticker, avatar }) => (
        <div key={ticker} style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "0 10px" }}>
          <Face ticker={ticker} avatar={avatar} size={168} />
          <div style={{ ...mono, marginTop: 8, fontSize: 38 }}>{`$${ticker}`}</div>
        </div>
      ))}
      {extra > 0 && <div style={{ ...mono, marginLeft: 14, fontSize: 52 }}>{`+${extra}`}</div>}
    </div>
  );
}

/** The same logo as the site's (components/sketch/Logo.tsx). The drawing is a bit bigger than the word's box because the streak runs past it. */
function Logo() {
  const [left, top, width, height] = [-LOGO.width * 0.1, LOGO.top - LOGO.height * 0.25, LOGO.width * 1.2, LOGO.height * 1.5];
  const streak = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="${left} ${top} ${width} ${height}" preserveAspectRatio="none">${draw(logoStreak)}</svg>`;
  return (
    <div style={{ display: "flex", position: "relative", padding: "5px 13px 0", fontSize: 64, lineHeight: 1, WebkitTextStroke: `1.2px ${theme.ink}` }}>
      <Drawing
        svg={streak}
        style={{ position: "absolute", left: "-10%", top: "-25%", width: "120%", height: "150%" }}
      />
      Mutuals
    </div>
  );
}

/** A face cut along its drawn circle, the same as AvatarPortrait. */
function Face({ ticker, avatar, size }: Pick<TeaserMember, "ticker" | "avatar"> & { size: number }) {
  const circle = sketchPaths("circle", size, size, `face-${ticker}`, { fill: "#FFFFFF", fillStyle: "solid", strokeWidth: size / 70 });
  const inside = circle.filter((p) => p.stroke === "none");
  const picture = size / AVATAR_FRAME.diameter;
  const person = createAvatar(openPeeps, { ...toDiceBear(avatar), ...uncropped }).toString();
  const placed = person.replace("<svg ", `<svg x="${size / 2 - picture * AVATAR_FRAME.centerX}" y="${-picture * AVATAR_FRAME.top}" width="${picture}" height="${picture}" `);
  const art = `<clipPath id="inside">${inside.map((p) => `<path d="${p.d}"/>`).join("")}</clipPath>${draw(inside)}<g clip-path="url(#inside)">${placed}</g>${draw(circle.filter((p) => p.stroke !== "none"))}`;
  // The drawn line can wander a little past the circle's box, so the picture is bigger than it on every side.
  const room = Math.ceil(size * 0.04);
  const across = size + 2 * room;
  return <Drawing svg={svg(across, across, `<g transform="translate(${room} ${room})">${art}</g>`)} width={across} height={across} style={{ margin: -room }} />;
}

function Drawing({ svg, ...props }: { svg: string } & Pick<React.ComponentProps<"img">, "width" | "height" | "style">) {
  // eslint-disable-next-line @next/next/no-img-element -- next/og draws a picture, so there's no page for next/image to help
  return <img alt="" src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} {...props} />;
}

/** Grid paper with a drawn edge. */
function paper(w: number, h: number) {
  const lines = (length: number) => Array.from({ length: Math.floor(length / 45) }, (_, i) => (i + 1) * 45);
  const grid = [...lines(w).map((x) => `M${x},0V${h}`), ...lines(h).map((y) => `M0,${y}H${w}`)].join("");
  const edge = draw(sketchPaths("rect", w - 48, h - 48, "invite-card", { strokeWidth: 5, roughness: 3 }));
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${theme.paper}"/><path d="${grid}" stroke="${theme.ink}" stroke-opacity="0.07" stroke-width="2"/><g transform="translate(24 24)">${edge}</g>`);
}

const svg = (w: number, h: number, art: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${art}</svg>`;

const draw = (paths: PathInfo[]) =>
  paths.map((p) => `<path d="${p.d}" fill="${p.fill ?? "none"}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
