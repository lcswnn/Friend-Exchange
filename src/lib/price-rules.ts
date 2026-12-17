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
  /** For the feed's jokes only: a person counts as this many shares, so 33 of them is "a third of you". Trading has no share limit. */
  personShares: 100,
  /** How many virtual shares each stock's pool holds at rest. Deeper pools move less per share: at 1,000, 1 share moves the price about 0.2%, 10 shares 2%, and 100 shares 23%. */
  poolDepth: 1_000,
  /** A buy can't take the pool below this share of its depth, which caps any one stock at 100× its reference price. */
  poolFloor: 0.1,
  /** What each trade costs on top, as a share of the chips that change hands. The chips are gone, not paid to anyone. */
  tradeFee: 0.005,
  /** A trade is refused, not filled, if its total came out this much worse than the estimate the person agreed to. */
  priceSlip: 0.02,
  /** With nobody trading, the gap trading opened between the market price and the reference price halves this often. */
  premiumHalfLifeHours: 72,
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
  /** How often the market engine moves every stock, and the most steps it makes up for after an outage. */
  stepMinutes: 2,
  catchUpSteps: 30,
  /** The farthest the engine can take a stock from where props and gossip have it: half to double. */
  marketMin: 0.5,
  marketMax: 2,
  /** How strongly the engine pulls a stock back toward where props and gossip have it, per day. */
  marketPull: 0.3,
  /** Outside trading hours, ticks are this much as big, and there are no events. */
  afterHoursCalm: 0.4,
  /** Each stock gets its own volatility (how much it swings in a day) at random in this range. normal is the middle. */
  volatilityMin: 0.02,
  volatilityMax: 0.06,
  volatilityNormal: 0.04,
  /** A volatility spike multiplies it by this, up to the cap, and it fades back with this half-life. Spikes are this share of events. */
  volatilityCap: 0.2,
  volatilityHalfLifeHours: 6,
  volatilitySpike: 2,
  volatilitySpikeChance: 0.1,
  /** How much a momentum surge or loss of confidence changes a stock's drift per day, the most it can be, and how fast it fades. */
  momentumKick: 0.06,
  momentumMax: 0.2,
  momentumHalfLifeHours: 12,
  /** Random events per stock per trading day, but no more than this many across a whole exchange. */
  eventsPerDay: 6,
  eventsPerExchangeDay: 40,
  /** How far momentum can tilt an event's direction, and how far being away from where props and gossip have it tilts it back. */
  eventTilt: 0.2,
  eventPull: 0.25,
  /** Down events are this much as big as up events. */
  eventDownScale: 0.8,
  /** The most one event can move a stock. Ones at least eventNotifyMove ring the bell for the person. */
  eventMax: 0.12,
  eventNotifyMove: 0.02,
  /** Event sizes: how likely each is, and how far it moves the stock. */
  events: {
    small: { chance: 0.7, min: 0.005, max: 0.02 },
    medium: { chance: 0.25, min: 0.02, max: 0.05 },
    large: { chance: 0.05, min: 0.05, max: 0.1 },
  },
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
