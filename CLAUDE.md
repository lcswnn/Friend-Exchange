# CLAUDE.md

## Product spec (always loaded)

@App-Design-Doc.md

App-Design-Doc.md is the source of truth for product rules. The import above loads it into every session. When this file and the spec disagree on product behavior, the spec wins. The reasoning and rejected options behind the spec's v1 decisions are in `docs/friend-exchange-v1-design.md`. It is not loaded automatically, so read it when you need to know why something was decided.

## What this project is

This project is a fun Stock Trading website where you can back or escape your friend's stock, to either pump the value up if they're doing well, or drop it if they are not. This app is a simple app, and it's not a full on trading app with so many trading things like call options, margin, etc etc.

The app has fake money/chips, and you invest them into your friends, or sell your positions for profit. The market moves how it is described in the App-Design-Doc.md. There is important information in the App-Design-Doc.md, so make sure to always consult that as we design and create the app.

## Design of the app

Visually, the app seems to be fun. It has "drawn edges" around the borders, and it's a paper color background with some sort of texture maybe, and a green main color to represent money. Profile Pictures use Dice Bear Open Peeps generator, and are based off of the ticker that the user claims. Users can edit their Profile Picture later after it's generated, then that combination is saved in the database. We can let the ticker be 5 letters long, so it can fit most names as well as more combinations in case the website does take off. The text and buttons are also "drawn", but the text is always legible throughout the whole application.

- **Tickers:** 2–5 letters A–Z, globally unique per account (see the spec for the change rules).
- **Avatars:** generated in the browser with `@dicebear/core` + `@dicebear/collection` (Open Peeps), seeded by the ticker. The editor has a reroll button plus ◀ ▶ pickers for hair, face, facial hair, accessories, skin, and clothing color. The chosen options are saved as JSON on the account.
- **Fonts:** Patrick Hand for all text. Space Mono for tickers and every number (prices, chips, percentages) so ticking numbers don't jitter. Load both with `next/font`.

The stock charts are also drawn, and the curves are not sharp. The data doesn't need to be shown as "exact" with sharp corners on the chart and lined up exactly with the dates that the values were, but rather it would be good to just have a good chart that goes well with the drawn/illustrated design.

The profile page wouldn't really have too much on it to start: just a tag in the upper left of the container with the default chosen pfp, your name, and your ticker under that. it would have your chart on the profile page that spans the whole container, and then below that are your most recent trades, your P&L stats and other money stats, etc.

## Tech Stack

We will use:

- Supabase for the database, as it is a quick implementation and has generous free tiers for text/transaction only websites (per my experience).
- Next.js (React + TypeScript) on Vercel for good interaction and quick deployment, as well as Claude Code being good at coding in React.
- Motion (formerly Framer Motion) for springy animations: ticking numbers, cards sliding in, the circuit-breaker shake.
- Run trades inside the database, not the browser. Each buy or sell should be a single Postgres function that checks chips, updates the price, and records the trade all at once. Otherwise two people trading at the same moment can corrupt prices, and anyone could cheat by editing requests from the browser.
- Use Rough.js for the hand drawn feel. It's lightweight and get's the sketchy look we want.
  - Use a fixed seed per element.
  - Possibly make a wobble for some elements in the app. Will have to see what looks good with the wobble, if anything. if we do implement, make the wobble on purpose using line boil.
  - **For now: no line boil anywhere.** Build static fixed-seed drawings. The owner will decide later where boil goes, if anywhere.
- The Chart lines are also going to be drawn with D3 Scales plus Rough.js for the lines. Chart data comes from the `price_points` table only, never from re-computing prices in the browser.

## Commands

- **Package manager: pnpm.** Never use npm or yarn here: npm 10 crashes resolving this project's dependencies, and mixing managers corrupts the lockfile (`pnpm-lock.yaml`).
- `pnpm dev`: dev server
- `pnpm build`: production build
- `pnpm lint`: ESLint
- `pnpm test`: Vitest unit tests (`src/**/*.test.ts`)
- `pnpm test:db`: database tests (`tests/db`). They run against a local copy of Supabase in Docker, never the hosted project: start Docker, then `pnpm db:start`. `pnpm db:reset` wipes it and reapplies `supabase/migrations`.
- Connecting a hosted Supabase project: `docs/supabase-setup.md`.
- Add packages with `pnpm add <pkg>` (or `pnpm add -D <pkg>` for dev tools).
