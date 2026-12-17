/**
 * Every number behind the game and its prices. All are starting values, meant to be tuned. Moves are fractions: 0.05 is 5%.
 * The database does the math (private.price_rules() in supabase/migrations), so change both together. A database test compares them.
 */
export const priceRules = {
  startChips: 1_000,
  /** Most people in one exchange. */
  maxMembers: 20,
  ipoPrice: 10,
  fundamentalsFloor: 1,
  /** Trading hours, in the exchange's time zone. */
  tradeFromHour: 8,
  tradeToHour: 20,
  /** How many shares there are of each person, and the most one friend can have. */
  sharesPerStock: 100,
  maxOwned: 33,
  /** How much one share backed or sold moves hype. */
  hypeStep: 0.01,
  hypeHalfLifeDays: 3,
  /** A day's move past this pauses trading, for this many hours. */
  haltSwing: 0.4,
  haltHours: 1,
  /** A pile-on: this many people, or this share of everyone else if that's more, backing out of one person within this many minutes. */
  pileOnPeople: 3,
  pileOnShare: 0.25,
  pileOnMinutes: 30,
  /** When the day's props open and lock, in Eastern time, and how long after that one without a result is called off. */
  propsOpenHour: 8,
  propsLockHour: 12,
  propsVoidHours: 36,
  /** Chips on each pick. */
  betMin: 10,
  betMax: 100,
  /** How far the biggest bet moves your stock: this much for a miss, and this times what it wins per chip for a hit. A 50/50 hit is worth one of these. */
  betMove: 0.02,
  /** On top of that, up for getting all three right and down for getting all three wrong. */
  sweepMove: 0.02,
  /** The most a day of props can move your stock. */
  propsDayUp: 0.15,
  propsDayDown: 0.08,
  marketMin: 0.9,
  marketMax: 1.1,
  /** The furthest daily ticks can take a stock from where it opened. */
  tickMax: 0.01,
  /** How strongly ticks pull the market back toward 1 each day. */
  tickPull: 0.1,
  /** The chance each day that someone gets Street chatter, and how far it moves them. */
  chatterChance: 1,
  chatterMin: 0.01,
  chatterMax: 0.02,
  /** Street chatter hours, in the exchange's time zone. */
  chatterFromHour: 8,
  chatterToHour: 20,
  /** The share of a news move that good news gets before it's confirmed. */
  rumor: 0.25,
  /** How long friends have to confirm news or call cap. */
  newsHours: 24,
  /** How many confirms it takes, and the fewest caps that undo it. Just 1 when only 1 or 2 people could vote. */
  newsConfirms: 2,
  /** How much gossip one person can post in a day, and counting what the AI turned down. */
  gossipADay: 1,
  newsTriesADay: 20,
  /** Most posts and replies the AI reads in a day (UTC): for one person across all their exchanges, and for the whole site. */
  aiChecksADay: 40,
  siteAiChecksADay: 5_000,
  /** The same for short checks: names, tickers, and the reasons on trades. */
  textChecksADay: 60,
  siteTextChecksADay: 20_000,
  /** The most one piece of gossip can ever move a price, whatever the sizes below say. */
  newsPostMax: 0.03,
  /** The most all the gossip about someone can move them in a day. */
  newsDayUp: 0.06,
  newsDayDown: 0.04,
  /** What gossip that's called cap costs whoever posted it. */
  secFine: 0.03,
  news: {
    minor: { up: 0.01, down: 0.005 },
    solid: { up: 0.02, down: 0.01 },
    major: { up: 0.025, down: 0.015 },
    legendary: { up: 0.03, down: 0.02 },
  },
  /** Seasons end on Sunday at this hour, in the exchange's time zone. */
  seasonEndHour: 20,
};
