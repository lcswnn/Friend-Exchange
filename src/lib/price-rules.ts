/**
 * Every number behind a stock's price. All are starting values, meant to be tuned. Moves are fractions: 0.05 is 5%.
 * The database does the math (private.price_rules() in supabase/migrations), so change both together. A database test compares them.
 */
export const priceRules = {
  ipoPrice: 10,
  fundamentalsFloor: 1,
  /** How much one share backed or sold moves hype. */
  hypeStep: 0.05,
  hypeHalfLifeDays: 3,
  marketMin: 0.9,
  marketMax: 1.1,
  /** The furthest daily ticks can take a stock from where it opened. */
  tickMax: 0.01,
  /** How strongly ticks pull the market back toward 1 each day. */
  tickPull: 0.1,
  chatterChance: 0.2,
  chatterMin: 0.02,
  chatterMax: 0.05,
  /** Street chatter hours, in the exchange's time zone. */
  chatterFromHour: 9,
  chatterToHour: 22,
  /** The share of a news move that good news gets before it's confirmed. */
  rumor: 0.25,
  newsDayUp: 0.2,
  newsDayDown: 0.1,
  news: {
    minor: { up: 0.02, down: 0.01 },
    solid: { up: 0.05, down: 0.03 },
    major: { up: 0.1, down: 0.06 },
    legendary: { up: 0.2, down: 0.1 },
  },
};
