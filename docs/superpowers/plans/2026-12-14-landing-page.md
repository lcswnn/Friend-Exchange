# Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold the Next.js app and build the signed-out landing page (`/`) with the Rough.js visual system, using mock data.

**Architecture:** A Next.js App Router project in the repo root. The pure logic (seed hashing, chart path building, color contrast) lives in `src/lib` and is unit-tested with Vitest. A `<Sketch>` client component draws Rough.js SVG outlines sized with ResizeObserver. Page sections are focused components in `src/components/landing`.

**Tech Stack:** Next.js (latest), TypeScript, Tailwind CSS v4, roughjs, d3-scale, d3-shape, motion, @dicebear/core + @dicebear/collection, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-landing-page-design.md` (with `App-Design-Doc.md` for all copy about the game).

## Global Constraints

- Colors (starting values): paper `#FBF6EA`, ink `#1A1A1A`, neon green `#3DF56B`, red `#E5484D`, and a darker green for text on paper. Grid lines at ~7% ink, ~24px spacing.
- Fonts: Patrick Hand for all text; Space Mono for tickers and every number; both loaded with `next/font/google`.
- Text on green buttons is ink (black), never white.
- Copy says "back" and never "own" or "buy" a person. Math and FAQ copy must match App-Design-Doc.md.
- No line boil. Rough.js uses a fixed seed per element.
- No Supabase calls. Only `.env.local.example` placeholders.
- Motion respects `prefers-reduced-motion`.

## Review Focus

1. A 320px-wide phone: the navbar, stock cards, and the math boxes must not overflow sideways. Check: no horizontal scroll at 320px.
2. Resize or rotate: `<Sketch>` redraws at the new size, with no stale outline. Check by resizing the browser.
3. Reduce-motion on: the ticker tape is static and the cards don't animate.
4. Green text on paper must hit at least 4.5:1 contrast. Pinned by a unit test in Task 2.
5. Before hydration or with JS off, a faint CSS border shows where each sketch will go. Check with JS disabled.

---

### Task 1: Scaffold the project

**Files:** Next.js scaffold in the repo root (`package.json`, `src/app/*`, configs), `.env.local.example`, `vitest.config.ts`.

- [ ] Run `create-next-app` (TypeScript, Tailwind, ESLint, App Router, `src/`, alias `@/*`) in a scratch folder and move the output into the repo, keeping the existing README, docs, and CLAUDE.md.
- [ ] Install `roughjs d3-scale d3-shape motion @dicebear/core @dicebear/collection` and dev deps `vitest @types/d3-scale @types/d3-shape`. Add `"test": "vitest run"`.
- [ ] Add `.env.local.example` with `NEXT_PUBLIC_SUPABASE_URL=` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=`.
- [ ] Verify: `npm run build` succeeds. Commit.

### Task 2: Pure helpers (TDD)

**Files:** `src/lib/seed.ts`, `src/lib/chart.ts`, `src/lib/contrast.ts`, `src/lib/theme.ts`, tests in `src/lib/*.test.ts`.

**Produces:**
- `seedFromString(s: string): number`: a deterministic positive 31-bit integer.
- `buildChartPath(values: number[], width: number, height: number, pad?: number): { d: string; points: [number, number][] }`: d3 `scaleLinear` plus `line().curve(curveCatmullRom)`. The first x equals pad, the last x equals width − pad, and all y values fall within [pad, height − pad].
- `contrastRatio(hexA: string, hexB: string): number`: the WCAG relative-luminance ratio.
- `theme`: `{ paper, ink, green, greenInk, red }` as hex strings, plus the same values as CSS variables in `globals.css`.

- [ ] Write the tests:
  - Seed: same string gives the same seed; "JAKE" and "MAYA" give different seeds; the result is > 0.
  - Chart: `[1,2,3]` at 300×100 with pad 8 has x range [8, 292], the highest value at y = 8 and the lowest at y = 92; a flat series stays in bounds.
  - Contrast: `contrastRatio('#000000','#FFFFFF') ≈ 21`; `contrastRatio(theme.ink, theme.green) ≥ 4.5`; `contrastRatio(theme.greenInk, theme.paper) ≥ 4.5`; `contrastRatio(theme.ink, theme.paper) ≥ 7`.
- [ ] Run `npm test`. Expected: FAIL (modules missing).
- [ ] Implement the helpers. Pick `greenInk` so that its test passes.
- [ ] Run `npm test`. Expected: PASS. Commit.

### Task 3: Theme, fonts, paper background

**Files:** `src/app/globals.css`, `src/app/layout.tsx`.

- [ ] Add Tailwind v4 `@theme` tokens (`--color-paper`, `--color-ink`, `--color-green`, `--color-green-ink`, `--color-red`; `--font-hand`, `--font-mono`).
- [ ] Draw the body background: paper color plus two `linear-gradient` grids at 24px with ~7% ink, and a subtle SVG-noise grain. Add `scroll-behavior: smooth` and a reduced-motion override.
- [ ] In `layout.tsx`, load Patrick Hand (weight 400) and Space Mono (400, 700) as CSS variables, and set the metadata title to "Friend Exchange".
- [ ] Verify: `npm run build` passes. Commit.

### Task 4: Drawn primitives

**Files:** `src/components/sketch/Sketch.tsx`, `src/components/sketch/SketchButton.tsx`, `src/components/sketch/RoughChart.tsx`, `src/components/Avatar.tsx`.

**Produces:**
- `<Sketch seed?: string, fill?: string, stroke?: string, roughness?: number, className?, as?: 'div'|'section'|'header'|'li'>`: wraps its children. Measures the box with ResizeObserver and draws a `rough.svg` rectangle into an absolutely positioned, `aria-hidden` SVG behind the content. Shows a faint CSS border until the first draw. Seed is `seedFromString(seed)`.
- `<SketchButton href, variant: 'primary'|'ghost', children>`: a link styled as a button. Primary uses the green fill with ink text.
- `<RoughChart values: number[], height?: number, color?: string, seed: string>`: measures its width, then calls `buildChartPath` and draws it with `rough.svg().path(d, { roughness, strokeWidth, seed })`.
- `<Avatar seed: string, size: number>`: a DiceBear `openPeeps` SVG via `createAvatar(...).toDataUri()`, memoized.

- [ ] Implement them. Verify with `npm run build` and `npm run lint`. Commit.

### Task 5: Landing sections + page

**Files:** `src/lib/mock.ts`, `src/components/landing/{Navbar,Hero,TickerTape,StockCard,HowItWorks,TheMath,Faq,Footer}.tsx`, `src/app/page.tsx`, `src/app/login/page.tsx`, `src/app/signup/page.tsx`.

**Consumes:** Task 4 primitives and Task 2 `theme`.

- [ ] `mock.ts`: three stocks (JAKE "Jake", MAYA "Maya", DEV "Dev"), each with a price, a change %, and 12–20 history values. Three feed items: a news headline "$JAKE SURGES AFTER LONG-DELAYED HALF MARATHON FINALLY SHIPS", Maya's trade backing $JAKE ×5 with caption "he actually did it", and Street chatter about $DEV. The FAQ answers follow the spec.
- [ ] Navbar: logo plus `#how-it-works`, `#the-math`, `#faq` on the left; Log in (ghost) and Sign up (primary) on the right. Below `md` the tabs go into a drawn ☰ toggle and Sign up stays visible.
- [ ] Hero: the line "YOUR FRIENDS ARE STOCKS NOW.", the subline, the primary **Claim your ticker** button (`/signup`), and the TickerTape (a Motion-scrolled loop that is static under reduced motion).
- [ ] HowItWorks: the 3 StockCards (stacked on mobile, 3 columns from `md`), the 3 drawn steps, and the sample feed with three distinct styles (headline in mono caps; trade with caption; Street chatter with a tag).
- [ ] TheMath: three formula boxes, the tier table (Minor +2/−1, Solid +5/−3, Major +10/−6, Legendary +20/−10), and the guardrails list.
- [ ] Faq: native `<details>` items wrapped in `<Sketch>`.
- [ ] Footer: a closing button plus a small line ("Play money only. Never real money.").
- [ ] Login and signup placeholder pages, each with a drawn card saying "Coming soon" and a link home.
- [ ] Verify: `npm run build`, `npm run lint`, `npm test` all pass; start `npm run dev`, `curl -s localhost:3000` returns 200 and contains "YOUR FRIENDS ARE STOCKS NOW." Commit.
