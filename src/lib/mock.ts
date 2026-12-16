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
  shares: 6,
  fundamentals: 11,
  hype: 1.3,
  market: 0.993,
  price: 14.2,
  hypeAfterHalfLife: 1.15,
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
  | { kind: "chatter"; text: string; ticker: string; changePct: number };

export const sampleFeed: SampleFeedItem[] = [
  {
    kind: "news",
    headline: "$JAKE SURGES AFTER LONG-DELAYED HALF MARATHON FINALLY SHIPS",
    detail: "Confirmed by 2 friends",
    ticker: "JAKE",
    changePct: 10,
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
    changePct: -4.2,
  },
];

export const faqs: { q: string; a: string }[] = [
  {
    q: "Is this real money?",
    a: "No. It's play chips only. Everyone starts with 1,000 chips in each exchange they join. Chips are never bought, sold, or cashed out.",
  },
  {
    q: "Can someone list me without asking?",
    a: "No. Only you can list yourself, by claiming your ticker. You can delist anytime with one tap, and anyone backing you is cashed out at the current price.",
  },
  {
    q: "What news is off-limits?",
    a: 'Health, breakups, bodies, money, job losses, and anything about race, ethnicity, nationality, religion, gender identity, sexual orientation, or disability. Those posts get rejected: "This one\'s off the exchange."',
  },
  {
    q: "What stops everyone piling on one person?",
    a: "Bad news moves nothing until friends confirm it, and news can drop a stock at most 10% a day. A sudden sell-off with no news behind it pauses trading and quietly tells the owner, who can freeze their stock or block people.",
  },
  {
    q: "What's Street chatter?",
    a: "Every so often, made-up traders push a stock up or down 2–5% for ridiculous reasons, and the owner gets a notification. The joke is always about the made-up trader, never about you.",
  },
  {
    q: "Who can see my exchange?",
    a: "Only its members. Exchanges are invite-only through your group chat's link, up to 20 people.",
  },
];
