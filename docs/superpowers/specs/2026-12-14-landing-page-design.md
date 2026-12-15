# Landing page (`/`): design

Dec 14, 2026 · short design (small job: project setup + one page)

> **Updated Dec 15, 2026 (hero only).** The owner asked for a hero that is only words. It replaces the Hero in "Page structure" below; every other section is unchanged. "YOUR FRIENDS ARE GOING PUBLIC" is one centered stack with the subline and one button under it (four headline lines on a phone, two on wider screens), with no ticker tape or charts. Gaps are shares of the headline size. The green marker swipes across PUBLIC once on load.

## Intent

Set up the Next.js project and build the page a signed-out or first-time visitor lands on, so the owner can see the visual style for real: Rough.js hand-drawn borders, the paper and grid background, the neon-leaning green, the Patrick Hand and Space Mono fonts, Open Peeps avatars, and a drawn chart. It is also the real public front door: it explains the game and gets people to sign up.

## Goals

- `/` renders the full landing page with mock data. There are no database calls.
- Every core visual piece appears at least once: drawn navbar, drawn buttons, drawn cards, a drawn chart, avatars, and the three feed-item styles.
- Mobile-first, and still good on desktop.

## Non-goals

- Sign-up and log-in. The buttons link to `/signup` and `/login` placeholder pages.
- The redirect for signed-in users to a dashboard. It comes with auth; this page always renders for now.
- Any Supabase tables, auth, or data. The owner's project stays empty. Only empty `.env.local.example` placeholders are added.
- Line boil (decided: none for now).

## Anti-goals

- Text that is hard to read anywhere, whether because of grid lines, green buttons, or hand fonts.
- Any page copy that contradicts App-Design-Doc.md. Math and FAQ text come from the spec.
- Wording that "owns" or "buys" a person. Copy says "back" (spec, Trust and safety → Language).

## Decided by the owner

- `/` is for visitors who aren't signed in or are visiting for the first time. Signed-in users will later be redirected to a dashboard.
- **Navbar:** "Friend Exchange" plus three tabs on the left. **Log in** and **Sign up** (green) on the right.
- **Tabs:** scroll to sections on the same page: **How it works** (a run-through example), **The math**, and **FAQ**.
- **Hero:** a catchy line in the middle of the page, with a green primary button.
- **Background:** warm paper color with faint grid-paper lines, light enough not to hurt readability.
- **Color:** main text and titles are black. Sign up and other important buttons are a light, near-neon green.
- **Content:** sample stock cards with example avatars and profiles.

## Page structure

1. **Navbar** (drawn bottom edge): logo text plus the tabs on the left; Log in (text button) and Sign up (green drawn button) on the right. On phones the tabs collapse into a drawn ☰ menu, and Sign up stays visible.
2. **Hero:** the catchy line (draft: "YOUR FRIENDS ARE STOCKS NOW."), a subline (draft: "Back the ones crushing it. Sell the ones fumbling."), and a green **Claim your ticker** button. A small ticker tape of the three sample stocks scrolls above or below it.
3. **How it works** (`#how-it-works`): a run-through with three made-up friends, $JAKE, $MAYA, and $DEV.
   - Three sample **stock cards**, each with an Open Peeps avatar seeded by the ticker, the name, the $TICKER, the price (Space Mono), the change (green ▲ / red ▼), and a small drawn chart.
   - Three drawn steps: 1 Claim your ticker → 2 Back your friends → 3 Post the news.
   - A sample feed with one of each item type: a news headline (all-caps terminal style), a friend's trade with a caption, and a Street chatter item with its tag.
4. **The math** (`#the-math`): Price = Fundamentals × Hype × Market as three drawn boxes, each with a plain-words line; the news tier table; and the guardrails (−10%/day news cap, $1 floor, circuit-breaker halt, bad news needs confirms).
5. **FAQ** (`#faq`): drawn accordion items. Draft questions: Is this real money? Can someone list me without asking? What news is off-limits? How do I leave? What's Street chatter?
6. **Closing button:** a second **Claim your ticker** button, then a small footer.

## Visual system

- **Paper:** a warm off-white background (starting value around `#FBF6EA`). A CSS grid of thin lines about every 24px at low opacity (starting value: ink at ~7%), plus a very subtle paper grain.
- **Ink:** near-black (`#1A1A1A`) for text and Rough.js strokes.
- **Green (primary):** a light near-neon green (starting value around `#3DF56B`) for primary buttons and up-moves. Text on green is black, because white on neon fails contrast. A slightly darker green is used for green _text_ on paper, so it stays readable.
- **Red:** for down-moves only (starting value around `#E5484D`).
- **Fonts:** Patrick Hand for all text, Space Mono for tickers and every number. Both are loaded with `next/font`.
- All colors live as theme tokens in one place.

## Approaches considered

- **A. Drawn in the browser, sized to fit (chosen).** A `<Sketch>` client component measures its box with ResizeObserver and draws a Rough.js SVG outline (or fill) behind its children, with a fixed seed per element. A faint plain CSS border shows until it draws, so there's no visible flash. Charts use a D3 scale with a smooth curve (`curveCatmullRom`) to make the path, and Rough.js draws it.
- **B. Drawn ahead of time on the server and stretched to fit.** Rejected: stretched strokes become uneven on fluid mobile layouts.
- **C. Drawn on the server, then redrawn in the browser.** Rejected: twice the code to fix a flash that A already hides.

## Tech calls (builder's, stated)

- Next.js (latest, App Router), TypeScript, Tailwind CSS, ESLint. The `src/` directory holds the code.
- Libraries: `roughjs`, `d3-scale`, `d3-shape`, `motion`, `@dicebear/core`, `@dicebear/collection`.
- Mock data lives in one file (`src/lib/mock.ts`).
- The tabs use plain anchor links with CSS smooth scrolling.
- Motion is used lightly: the ticker tape and a gentle slide-in of the cards as they scroll into view. It's off when the system's reduce-motion setting is on.
- `.env.local.example` contains `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=`. No Supabase packages yet.

## Left to the builder

The exact seeds, the stroke roughness, the spacing, the exact shades within the starting values above, and the final draft copy (the owner will rewrite whatever they want after seeing it).
