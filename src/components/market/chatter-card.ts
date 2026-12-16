import type { PathInfo } from "roughjs/bin/core";
import { AVATAR_FRAME, avatarPicture } from "@/components/AvatarPortrait";
import { LOGO, logoStreak } from "@/components/sketch/logo-streak";
import { roughPath, sketchPaths } from "@/components/sketch/rough";
import type { Stock } from "@/lib/market";
import { fitText } from "@/lib/share-card";
import { theme } from "@/lib/theme";

const SIZE = 1080;
const EDGE = 84;

/** Street chatter as a square picture for a group chat: who, how far they moved, and the joke. */
export async function drawChatterCard(person: Pick<Stock, "ticker" | "avatar">, text: string, changePct: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const hand = getComputedStyle(document.body).fontFamily;
  const mono = `${getComputedStyle(document.documentElement).getPropertyValue("--font-space-mono")}, monospace`;
  const face = new Image();
  face.src = avatarPicture(person.avatar, SIZE);
  await Promise.all([face.decode(), document.fonts.load(`60px ${hand}`), document.fonts.load(`700 60px ${mono}`)]);

  const write = (words: string, x: number, y: number, font: string, color: string = theme.ink) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(words, x, y);
  };

  // Grid paper with a drawn edge
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = "rgb(26 26 26 / 0.07)";
  for (let i = 45; i < SIZE; i += 45) {
    ctx.fillRect(i, 0, 2, SIZE);
    ctx.fillRect(0, i, SIZE, 2);
  }
  paint(ctx, sketchPaths("rect", SIZE - 60, SIZE - 60, "chatter-card", { strokeWidth: 5, roughness: 3 }), 30, 30);

  ctx.font = `50px ${hand}`;
  paint(ctx, sketchPaths("highlight", ctx.measureText("Street chatter").width + 28, 76, "chatter-card-tag", { fill: theme.green, roughness: 3 }), EDGE - 10, 72);
  write("Street chatter", EDGE + 4, 126, `50px ${hand}`);
  drawLogo(ctx, hand);

  // The face, cut along its drawn circle
  const across = 310;
  const circle = sketchPaths("circle", across, across, `face-${person.ticker}`, { fill: "#FFFFFF", fillStyle: "solid", strokeWidth: 5 });
  const inside = circle.filter((p) => p.stroke === "none");
  const picture = across / AVATAR_FRAME.diameter;
  paint(ctx, inside, EDGE, 190);
  ctx.save();
  ctx.translate(EDGE, 190);
  const cut = new Path2D();
  for (const p of inside) cut.addPath(new Path2D(p.d));
  ctx.clip(cut);
  ctx.drawImage(face, across / 2 - picture * AVATAR_FRAME.centerX, -picture * AVATAR_FRAME.top, picture, picture);
  ctx.restore();
  paint(ctx, circle.filter((p) => p.stroke !== "none"), EDGE, 190);

  const up = changePct >= 0;
  const color = up ? theme.green : theme.redInk;
  write(`$${person.ticker}`, EDGE + across + 50, 328, `700 104px ${mono}`);
  const [tip, base] = up ? [370, 446] : [446, 370];
  paint(ctx, roughPath(`M462,${base} L506,${tip} L550,${base} Z`, "chatter-card-arrow", { stroke: color, fill: color, fillStyle: "solid", strokeWidth: 4 }), 0, 0);
  write(`${Math.abs(changePct).toFixed(1)}%`, 574, 446, `700 104px ${mono}`, color);

  const joke = { width: SIZE - 2 * EDGE, height: 450, sizes: [92, 84, 76, 68, 60, 52], lineHeight: 1.18 };
  const { size, lines } = fitText(text, joke, (size) => (line) => {
    ctx.font = `${size}px ${hand}`;
    return ctx.measureText(line).width;
  });
  const step = size * joke.lineHeight;
  const top = 545 + (joke.height - lines.length * step) / 2;
  lines.forEach((line, i) => write(line, EDGE, top + i * step + size * 0.88, `${size}px ${hand}`));

  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("No picture"))), "image/png"));
}

function paint(ctx: CanvasRenderingContext2D, paths: PathInfo[], x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const p of paths) {
    const path = new Path2D(p.d);
    if (p.fill && p.fill !== "none") {
      ctx.fillStyle = p.fill;
      ctx.fill(path);
    }
    if (p.stroke !== "none") {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.strokeWidth;
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

/** The same logo as the site's (components/sketch/Logo.tsx), in the top right corner. */
function drawLogo(ctx: CanvasRenderingContext2D, hand: string) {
  const size = 58;
  ctx.save();
  ctx.font = `700 ${size}px ${hand}`;
  const word = ctx.measureText("Mutuals").width;
  const width = word + size * 0.4;
  ctx.translate(SIZE - EDGE - width, 78);
  ctx.save();
  ctx.scale(width / LOGO.width, size / LOGO.height);
  paint(ctx, logoStreak, 0, -LOGO.top);
  ctx.restore();
  ctx.fillStyle = ctx.strokeStyle = theme.ink;
  ctx.lineWidth = size * 0.018;
  ctx.fillText("Mutuals", size * 0.2, 48);
  ctx.strokeText("Mutuals", size * 0.2, 48);
  ctx.restore();
}
