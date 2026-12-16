# Dashboard and profile

> Updated 2026-12-16: real exchanges and trading replaced the sample market, the Exchanges tab was added, and fundamentals and hype came off the dashboard. App-Design-Doc.md has the current rules.

2026-12-14. Layout and rules approved by the owner ("go with your picks").

## What it is

The first page after signing in: a hand-drawn take on a Yahoo Finance or Schwab dashboard. It replaces the "You're listed" placeholder at `/home`. Your own page, with your friends list, is at `/profile`.

## Decisions

| Question | Decision |
| --- | --- |
| Who can you find in search? | Only people you share an exchange with, and exchanges you're in. Rejected: anyone by exact ticker, and open browsing. Both need public profiles, which the product spec rules out. |
| What is a friend? | Anyone you share an exchange with. No friend requests. |
| Several exchanges? | One at a time, with a switcher. Prices and chips are separate per exchange, so they are never mixed. |
| Where does the data come from? | A made-up sample market until exchanges exist, with a visible "Sample market" note. The signed-in person's name, ticker, and avatar are real. |
| Can others see `/profile`? | No. It's only ever your own. Other people's pages still belong at `/x/[exchange]/[ticker]`, later. |

## Layout

- **Top:** logo, a Feed tab, oval search box, your money as a chip (net worth; opens the full breakdown), notifications bell, your avatar (profile, log out). Ticker tape under it.
- **Left:** trending friends, the biggest moves today in either direction.
- **Middle:** a stock's price, large drawn chart (1D, 1W, All), and key numbers. It starts on your own stock. Picking anyone in search, trending, holdings, or the feed shows them here.
- **Right:** who you're backing.
- **Feed:** on its own page at `/feed`, opened from the tab, with the exchange switcher. Moved off the dashboard on 2026-12-16 so it's easier to find and read. Shows every trade, news, big price moves (±5%, 10%, 20%, 30% in a day), Street chatter, and new listings. Ten at a time. The tab counts items newer than the last one you saw in this exchange, leaving out your own trades, and clears when you open the feed.
- **Phones:** one column: chart, who you're backing, trending. The money chip sits beside the search box.

## Look

- One sheet of graph paper ruled into columns with drawn lines, not a grid of matching cards. The chart is the only white panel.
- The highlighter means one thing here: what you're looking at now (the selected friend and time range).
- The chart carries a handwritten note where news moved the price. This is the page's one flourish.
- Static drawings, no line boil. Patrick Hand for text, Space Mono for tickers and numbers.

## Settings

`/settings`, reached from the avatar menu and the profile tag.

- **Avatar:** the same editor as sign-up. Nothing changes until you save.
- **Ticker:** once every 30 days. The first change is allowed at any time after signing up. It asks for confirmation first, since it can't be undone for 30 days.
- The old ticker is held for 30 days for its last owner, then anyone can claim it. The avatar doesn't change with the ticker.
- The database enforces all of this (`change_ticker`, `update_avatar`, and a trigger on `accounts`), including when a ticker is changed by hand in the Supabase dashboard.

## Swapping in real data

`sampleExchanges()` in `src/lib/sample-market.ts` returns the same `Exchange[]` shape the database will. The market layout is the only caller, so real data replaces that one call.

## Not included

Trading buttons, posting news, creating or joining an exchange, and the leaderboard. Nothing on the page pretends to do these.
