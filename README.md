# DraftSimulatorPro

NFL mock draft simulator built with Astro on Cloudflare Workers and Supabase. Project rules live in [CLAUDE.md](CLAUDE.md).

## Setup

Requires Node 22.23.4 or newer.

```sh
npm install
cp .env.example .env   # optional: the app runs without Supabase and reports it as not configured
npm run dev
```

## Checks

```sh
npm run lint
npm run test
npm run build
npm run test:e2e       # writes desktop and mobile screenshots to screenshots/
npm run test:db        # needs a disposable Postgres, see supabase/tests/run.sh
```

### Tests with a database

Draft rooms, the draft-night console, the signed-in half of `tests/e2e/admin.spec.ts` and saving a mock need a local Supabase, which needs Docker. Without one, the room and admin tests are skipped and the simulator test ends at the report in the draft room.

```sh
npm run supabase:start
set -a; eval "$(npm run -s supabase:env)"; set +a
npm run supabase:seed   # runs the pipeline against it
npm run -s supabase:env | grep SECRET > .dev.vars   # the Worker's secrets
npx playwright test e2e/admin e2e/simulator e2e/rooms e2e/draft-night e2e/regrades
```

## Simulator

`/simulator` is the setup screen and `/simulator/draft` the draft room. All of a draft's settings, its seed included, are in the draft room URL. The rules, CPU teams, trades and grades are in `src/lib/engine`.

Without a database the simulator runs on `src/lib/simulator/baseline.json`: the seeded draft order, estimated needs and placeholder prospects. The draft order and team pages use `src/lib/order/baseline.json`, which adds this season's games. `scripts/export-baseline.mjs` rewrites both.

Saving a mock needs two things in the Supabase project:

- Anonymous sign-ins turned on (Authentication, Sign In / Providers). Guests get an anonymous session when their draft ends.
- `SUPABASE_SECRET_KEY` as a Worker secret. The server replays each draft, grades it itself and writes it with that key.

## Draft rooms

`/rooms/new` opens a private room and `/room/CODE` is its lobby, then its draft, then `/leaderboard`. The rules are in `src/lib/engine/roomDraft.ts`, what people can do is in `src/lib/rooms/actions.ts`, and the guards against two people making the same pick are described at the top of `supabase/migrations/0004_draft_rooms.sql`.

- The database holds the draft. It broadcasts "changed" on a private Realtime topic, and each browser reads the room again.
- When the clock runs out, a browser in the room asks the server to pick. A cron trigger in `wrangler.jsonc` runs `src/worker.ts` every minute for rooms nobody has open. To run it by hand against `npm run preview`: `curl localhost:4321/cdn-cgi/handler/scheduled`.

Rooms and accounts need these settings in the Supabase project:

- Anonymous sign-ins on, and `SUPABASE_SECRET_KEY` as a Worker secret, as for saved mocks.
- "Confirm email" on (Authentication, Sign In / Providers, Email). With it off, a guest could add an address that is not theirs.
- `https://your-domain/auth/callback` in the list of redirect URLs.
- Your own SMTP server for sign-in emails. The built-in one only sends a few an hour.
- For Google: set up the provider, turn on manual linking so guests can keep their account, and build with `PUBLIC_GOOGLE_SIGN_IN=true`.

## Draft night

`/admin/draft-night` is where the real 2027 picks go in. Finished rooms are scored against them on their leaderboard, under Bragging rights. Open leaderboards update by themselves.

Before the draft:

1. Load the final board with Import CSV on `/admin/board`. A mocked player only scores if the real pick is entered as that same player.
2. Add the compensatory picks on `/admin`, so pick numbers after round 3 line up.
3. Check `DRAFT_STARTS_AT` in `src/lib/draft/year.ts`. Room picks made after it score nothing.
4. Rehearse. Before that time the console marks entries as tests and has a button to clear them all.

During it, type part of a name and press Enter. The next pick and its team are filled in; change the team if the pick was traded. A pick that fails to save stays on the list with a button to try again.

Afterwards, `sync_draft_results.py` copies the draft from nflverse once a day from April 30 to May 10. "Check picks" lists every difference, and nothing changes until an admin takes nflverse's version.

The points are in `src/lib/engine/roomScoring.ts`. Each pick earns its best rule once, and scores are worked out when a page is read, never stored.

## GM grades and regrades

`/gm-grades` grades everyone who has run an NFL draft since 2007. `/mock/[slug]?view=regrades` and `/my-mocks?view=regrades` show a saved mock's grade after each of its players' first three seasons. The model is in `scripts/pipeline/gm_model.py`, and `/methodology` explains it to readers.

- `data/gm_tenures.csv` says who ran each team's drafts. **Update it whenever a GM changes**: give the last draft of whoever left, and add a row for whoever comes in. `seed_gm_tenures.py --dry-run` checks that every draft has someone and every row has a source and a note.
- These are public statements about real people. Leave `authority` at `unclear` when no source says who made the picks; the page then says so.
- `control_type` is `shared` for someone who held the title while another person had final say, and `coach_gm` for a head coach with final say.
- Without a database the pages use `src/lib/gm/baseline.json`. After changing the CSV or the model, rewrite it with `compute_gm_grades.py --dry-run --write-baseline`.
- `regrade_saved_mocks.py` prints every mocked player it could not find among the drafted ones. Look through that list: a spelling it missed counts against the user.

## Traffic

- Pages that are the same for everyone call `cachePage()` from `src/lib/cache.ts`: five minutes for the draft order, teams, big board, simulator setup and saved mocks, an hour for the rest. After an edit in `/admin`, those pages can be up to five minutes behind. A page nobody has opened for a while can show its first visitor a copy up to an hour old.
- This turns on Cloudflare's cache in front of the Worker. With it on, Cloudflare counts requests for static files as Worker requests too.
- `POST /api/mocks` and `POST /api/rooms` allow 10 a minute per person and 60 a minute per address, set in `wrangler.jsonc`. Cloudflare counts these per location, so they stop floods and are not exact.
- `PUBLIC_AD_SLOTS=true` at build time shows the space reserved for ads on the draft order, team and saved mock pages. No ads are wired up.
- `src/lib/entitlements.ts` has the free and paid limits. They apply only when the Worker's `ENABLE_PRO_GATES` is `true`, and it is off. Of the four limits, only room size is enforced so far, by the host's plan. Trades per mock, custom boards and ad-free pages still need their checks, and there is no way to pay yet.

## Share cards

`/api/og/mock/[slug].png` draws a saved mock as a 1200 by 630 PNG, `/api/og/room/[code].png` a finished room's standings against the real draft, `/api/og/gm/[slug].png` a GM's draft record, and `/api/og/site.png` is the card for every other page. The designs are in `src/lib/og/cards.tsx`. Satori lays them out and resvg turns them into pixels, both as Wasm.

- Drawing a card takes more CPU time than the 10 ms per request on Cloudflare's free Workers plan, so production needs the paid plan.
- Cards are cached at the edge (a week, or a minute for rooms) with the Cache API, which only works on a custom domain, not on workers.dev.
- Links and card addresses use `PUBLIC_SITE_URL`, so set it to the address people visit.
- After updating a `@fontsource` package, run `uv run scripts/build-og-fonts.py`.

## Analytics

Set `PUBLIC_PLAUSIBLE_DOMAIN` at build time to count `mock_started`, `trade_completed`, `mock_completed`, `mock_shared`, `room_created`, `room_joined` and `room_shared` in Plausible. Without it nothing is sent.

## Data and admin

`scripts/pipeline` loads games, the draft order, the trade curve and prospects. See [its README](scripts/pipeline/README.md) for setup.

`/admin` edits traded picks, compensatory picks, cap space, team needs and the big board. To become an admin, sign in at `/admin` once, then run this in the Supabase SQL editor:

```sql
update public.user_profiles set is_admin = true
where id = (select id from auth.users where email = 'you@example.com');
```

## Deploy

Cloudflare Workers Builds deploys `main`: build command `npm run build`, deploy command `npx wrangler deploy`. To deploy by hand, run the command below.

`PUBLIC_*` variables are inlined at build time, so set them before building. Runtime secrets go in with `npx wrangler secret put SUPABASE_SECRET_KEY`.

```sh
npm run deploy
```
