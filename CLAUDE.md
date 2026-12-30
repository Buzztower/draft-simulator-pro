# DraftSimulatorPro (draftsimulatorpro.com)

Solo-developer NFL mock draft simulator, multiplayer draft room, and historical draft grading platform.

## Stack
- Framework: Astro (latest stable, 5+ / v7) with `@astrojs/cloudflare` targeting Cloudflare Workers (`wrangler.jsonc`, `output: 'server'`). Keep pages static or server-rendered Astro by default; use React islands (`client:load` or `client:visible`) only for interactive UI (draft room, live rooms, trade modal, board editor, admin pick entry).
- Language & Styling: TypeScript (`strict: true`), Tailwind CSS v4 (`@tailwindcss/vite`, CSS-first `@theme` tokens in `src/styles/tokens.css`).
- Database, Auth & Realtime: Supabase (Postgres with Row Level Security, Supabase Auth with Google/magic link + anonymous guest sessions, Supabase Realtime Presence + Broadcast + Postgres Changes for private rooms).
- Data Pipeline: Python 3.12 scripts in `scripts/pipeline/` using `nflreadpy` (Polars) and CollegeFootballData API, scheduled via GitHub Actions.
- Testing & Quality: Vitest (unit/engine logic), Playwright (E2E + desktop/mobile visual screenshots), ESLint + Prettier, `astro check`.

## Commands
- `npm run dev`: Start Astro dev server with Cloudflare bindings.
- `npm run build`: Production build (`astro check && astro build`).
- `npm run test`: Run Vitest unit tests (draft engine, tiebreakers, trade curve, grading).
- `npm run test:e2e`: Run Playwright E2E and screenshot verification.
- `npm run lint`: Run ESLint and type checks.
- `npx wrangler deploy`: Deploy Worker and static assets to Cloudflare.
- `uv run scripts/pipeline/sync_nflverse.py`: Run nflverse ingestion locally.

## Architecture & Code Conventions
- Keep all pure simulation logic (CPU drafting, NFL draft-order tiebreakers, original trade value curve, draft grading, room scoring) in `src/lib/engine/` as pure, deterministic TypeScript modules with seedable RNG and 100% unit test coverage.
- Never put business logic or direct DB writes inside React components. Route mutations through Astro API endpoints (`src/pages/api/`) or typed Supabase RPCs validated with Zod.
- Keep PRs small and focused (one feature slice or vertical path per PR). Always use Plan mode before touching more than 3 files or changing database schema.
- Every database change must be a numbered SQL migration in `supabase/migrations/` with explicit RLS policies.

## Design System Rules
- Aesthetic: Dark-mode-first "War Room" sports-tech UI (high data clarity, architectural hairline borders, crisp tabular numerals, restrained emerald accent).
- Design tokens in `src/styles/tokens.css` and `/style-guide` override any generic defaults from the `frontend-design` skill. Ask before changing fonts or core palette tokens.
- Palette:
  - Canvas `#0B0E14`, Surface `#121722`, Elevated `#1A2130`, Border `#263042`.
  - Text Primary `#F3F6FA`, Secondary `#94A3B8`, Muted `#64748B`.
  - Accents: Turf Emerald `#10B981` (on-the-clock / good value), Draft Amber `#F59E0B` (trades / alerts), Clock Red `#EF4444` (urgent / reach), Telemetry Cyan `#38BDF8` (links / active focus).
- Typography: `Barlow Condensed` (display headings, pick numbers, grade stamps), `DM Sans` (UI copy), `JetBrains Mono` with `font-variant-numeric: tabular-nums` (timers, trade values, cap space, ranks).
- Team identity: Plain team names and 2-3 letter monospace code badges (`ARI`, `BUF`, `KC`) with a subtle muted 3px accent strip. Never display NFL/NCAA logos, helmets, uniforms, or player headshots.
- Motion: 150-200ms `ease-out` transitions only. Always honor `prefers-reduced-motion: reduce`.
- Accessibility: WCAG AA contrast, visible focus rings, full keyboard controls in the draft room (`/` search, arrows + Enter draft, `T` trade, `Esc` close), `aria-live="polite"` for pick announcements.
- Mobile first: Draft room must work cleanly at 390px width with a sticky bottom "On the Clock" bar, 44px minimum touch targets, and tabbed navigation (`Board`, `Prospects`, `My Picks`, `Trades`).

## Data & Legal Rules
- Allowed data sources only:
  - `nflverse` via `nflreadpy` (CC-BY 4.0, include attribution in footer/about). Skip FTN charting datasets (share-alike). Note: `career_av` is empty and 2026 AV is 0; use `w_av` plus snap counts, games played, and EPA for recent classes.
  - CollegeFootballData.com API (cached server-side in Postgres; never expose raw bulk dumps or client API keys).
  - Curated GM tenures from Wikipedia (attribute CC BY-SA 4.0) verified against team announcements.
  - Manual admin entries (`/admin`) for traded future picks, compensatory picks, cap baselines, team needs, and live draft-night picks.
- Original math only: Use our own historical-outcome trade value curve (`src/lib/engine/tradeCurve.ts`). Never copy or label Jimmy Johnson, Rich Hill, or Over The Cap trade charts.
- Non-affiliation: Keep the non-affiliation disclaimer ("DraftSimulatorPro is not affiliated with, endorsed by, or sponsored by the NFL, NCAA, or any member club.") in the global footer and on generated OG share cards.

## Definition of Done
Before marking any task or phase complete:
1. `npm run build` and `npm run test` pass with zero errors or TypeScript warnings.
2. Any UI change is verified in a real browser with Playwright screenshots at desktop (1440x900) and mobile (390x844), visually inspected for layout, contrast, overflow, and hierarchy.
3. New endpoints validate input with Zod and enforce Supabase RLS / auth checks.
4. No console errors, hydration mismatches, or layout shift regressions.

## Never-Do List
- Never scrape NFL.com, Pro Football Reference, Over The Cap, Spotrac, PFF, Tankathon, or NFL Mock Draft Database.
- Never bundle or hotlink NFL team logos, NCAA logos, or player headshots.
- Never ship Jimmy Johnson, Rich Hill, or Fitzgerald-Spielberger/OTC trade value tables.
- Never ingest `nflverse` FTN share-alike data.
- Never put heavy client-side JS on static marketing, SEO, or report pages (keep them pure Astro).
- Never bypass Supabase RLS using the service role key inside client-accessible routes without explicit server-side auth verification.
- Never commit secrets, `.env` files, or API keys.
