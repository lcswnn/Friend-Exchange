import type { AvatarOptions } from "./avatar";

/** What anyone with an invite link can see. */
export type Teaser = { name: string; full: boolean; joined: boolean; members: TeaserMember[] };
export type TeaserMember = { ticker: string; avatar: AvatarOptions; price: number; /** Over the past day, the same as on the dashboard. */ changePct: number };

/** Every price wobbles by up to this much a day on its own, in percent, so a smaller move isn't worth showing off. */
const WOBBLE = 1;

/** Whoever moved the most in the past day, up or down. Null when nobody really did. */
export function topMover<M extends Pick<TeaserMember, "ticker" | "changePct">>(members: M[]): M | null {
  const [top] = members.toSorted((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  return top && Math.abs(top.changePct) >= WOBBLE ? top : null;
}
