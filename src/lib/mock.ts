/** Made-up sample data for the landing page. Not real members. */
export type SampleStock = {
  ticker: string;
  name: string;
  price: number;
  changePct: number;
  tagline: string;
  history: number[];
};

export const sampleStocks: SampleStock[] = [
  {
    ticker: "JAKE",
    name: "Jake",
    price: 14.2,
    changePct: 12.4,
    tagline: "Finally ran the half marathon",
    history: [
      10, 10.1, 9.9, 10.3, 10.6, 10.4, 11.0, 11.3, 11.1, 11.9, 12.6, 12.4, 13.1,
      13.8, 14.2,
    ],
  },
  {
    ticker: "MAYA",
    name: "Maya",
    price: 11.05,
    changePct: 2.1,
    tagline: "Made desserts for the party. Sooo yummy!",
    history: [
      10, 10.4, 10.2, 10.7, 10.5, 10.9, 10.6, 10.8, 11.2, 10.9, 10.8, 11.0,
      11.05,
    ],
  },
  {
    ticker: "DEV",
    name: "Dev",
    price: 9.1,
    changePct: -4.2,
    tagline: "Said he'd be here 40 minutes ago. Sorry!",
    history: [
      10, 10.2, 10.5, 10.3, 10.1, 9.8, 9.9, 9.6, 9.7, 9.5, 9.6, 9.3, 9.1,
    ],
  },
];

/** How $JAKE got to the price on its card, for "The math". A test checks it against the price rules. */
export const priceExample = {
  ticker: "JAKE",
  news: "major",
  newsText: "the half marathon",
  /** Shares friends have taken out of $JAKE's pool. */
  shares: 123,
  /** Three 50/50 picks, all right, at the biggest bet. */
  propsPct: 8,
  fundamentals: 11.07,
  /** (pool depth ÷ shares left in the pool)², rounded. */
  hype: 1.3,
  market: 0.9866,
  price: 14.2,
  /** The hype after one premium half-life with nobody trading: half the taken shares drift back. */
  hypeAfterHalfLife: 1.135,
} as const;

export type SampleFeedItem =
  | {
      kind: "news";
      headline: string;
      detail: string;
      ticker: string;
      changePct: number;
    }
  | {
      kind: "trade";
      who: string;
      ticker: string;
      shares: number;
      caption: string;
    }
  | { kind: "props"; who: string; ticker: string; hits: number; legs: number; changePct: number }
  | { kind: "chatter"; text: string; ticker: string; changePct: number };

export const sampleFeed: SampleFeedItem[] = [
  { kind: "props", who: "Jake", ticker: "JAKE", hits: 3, legs: 3, changePct: 8 },
  {
    kind: "news",
    headline: "$JAKE SURGES AFTER LONG-DELAYED HALF MARATHON FINALLY SHIPS",
    detail: "Confirmed by 2 friends",
    ticker: "JAKE",
    changePct: 2.5,
  },
  {
    kind: "trade",
    who: "Maya",
    ticker: "JAKE",
    shares: 5,
    caption: "he actually did it",
  },
  {
    kind: "chatter",
    text: "A retired dentist in Tampa dumped 40 shares of $DEV after mistaking it for a crypto coin.",
    ticker: "DEV",
    changePct: -1.8,
  },
];

export const faqs: { q: string; a: string }[] = [
  {
    q: "Is this real money?",
    a: "No. It's play chips only. Everyone starts each week with 1,000 chips in every exchange they're in. Chips are never bought, sold, or cashed out.",
  },
  {
    q: "What are props?",
    a: "Up to three yes or no questions a day, like whether it'll hit 45° in Boston. Everyone gets the same ones, and your friends' picks stay hidden until picks lock at noon Eastern. Right picks win chips, long shots win more, and how you do moves your own stock. Skip a day and nothing happens.",
  },
  {
    q: "What happens on Sunday?",
    a: "The season ends at 8pm. Whoever has the most wins, whoever has the least wears a silly badge for a week, and everyone goes back to 1,000 chips and a $10 stock. Your pick record sticks around.",
  },
  {
    q: "Can someone list me without asking?",
    a: "No. Only you can list yourself, by claiming your ticker. You can delist anytime with one tap, and anyone backing you gets their shares cashed out.",
  },
  {
    q: "What gossip is off-limits?",
    a: 'Health, breakups, bodies, money, job losses, and anything about race, ethnicity, nationality, religion, gender identity, sexual orientation, or disability. Those posts get rejected: "This one\'s off the exchange."',
  },
  {
    q: "What stops everyone piling on one person?",
    a: "Bad news moves nothing until friends confirm it, and gossip can drop a stock at most 4% a day. Every share backed costs more than the last, so piling in gets expensive fast. A sudden sell-off with nothing behind it pauses trading and quietly tells the owner, who can freeze their stock or block people.",
  },
  {
    q: "What's Street chatter?",
    a: "A few times a day, made-up traders push your stock up or down, usually 1–2% and now and then up to 10%, for a ridiculous reason. The joke is always about the made-up trader, never about you.",
  },
  {
    q: "Who can see my exchange?",
    a: "Only its members. Exchanges are invite-only through your group chat's link, up to 20 people.",
  },
];
