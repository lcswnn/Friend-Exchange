import { priceRules } from "../../src/lib/price-rules";

/** Rounds like Postgres's round(x, 6) before chips are rounded to the cent, so tiny float errors don't tip a cent. */
const six = (x: number) => Math.round(x * 1e6) / 1e6;

/**
 * The constant-product pool, worked out here independently of the database so tests can check its answers.
 * k = depth² × reference. Market price = k ÷ pool². Buying n shares takes the pool from x to x − n and costs k/(x−n) − k/x.
 */
export function amm(side: "back" | "out", shares: number, { reference = priceRules.ipoPrice, depth = priceRules.poolDepth, pool = depth, fee = priceRules.tradeFee }: { reference?: number; depth?: number; pool?: number; fee?: number } = {}) {
  const k = depth * depth * reference;
  const poolAfter = side === "back" ? pool - shares : pool + shares;
  const amount = side === "back" ? k / poolAfter - k / pool : k / pool - k / poolAfter;
  const total = side === "back" ? Math.ceil(six(amount * (1 + fee)) * 100) / 100 : Math.floor(six(amount * (1 - fee)) * 100) / 100;
  const priceBefore = k / pool ** 2;
  const priceAfter = k / poolAfter ** 2;
  return { amount, fee: amount * fee, total, poolAfter, priceBefore, priceAfter, avgPrice: amount / shares, impact: priceAfter / priceBefore - 1 };
}
