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
  /** How long friends have to confirm news or call cap. */
  newsHours: 24,
  /** How many confirms it takes, and the fewest caps that undo it. Just 1 when only 1 or 2 people could vote. */
  newsConfirms: 2,
  /** How much news one person can post in a day: about themselves, about friends, and counting what the AI turned down. */
  pressADay: 2,
  tipsADay: 5,
  newsTriesADay: 20,
  /** Most posts and replies the AI reads in a day (UTC): for one person across all their exchanges, and for the whole site. */
  aiChecksADay: 40,
  siteAiChecksADay: 5_000,
  /** The same for short checks: names, tickers, and the reasons on trades. */
  textChecksADay: 60,
  siteTextChecksADay: 20_000,
  newsDayUp: 0.2,
  newsDayDown: 0.1,
  news: {
    minor: { up: 0.02, down: 0.01 },
    solid: { up: 0.05, down: 0.03 },
    major: { up: 0.1, down: 0.06 },
    legendary: { up: 0.2, down: 0.1 },
  },
};
