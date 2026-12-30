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

Draft rooms, the signed-in half of `tests/e2e/admin.spec.ts` and saving a mock need a local Supabase, which needs Docker. Without one, the room and admin tests are skipped and the simulator test ends at the report in the draft room.

```sh
npm run supabase:start
set -a; eval "$(npm run -s supabase:env)"; set +a
npm run supabase:seed   # runs the pipeline against it
npm run -s supabase:env | grep SECRET > .dev.vars   # the Worker's secrets
npx playwright test e2e/admin e2e/simulator e2e/rooms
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

## Share cards

`/api/og/mock/[slug].png` draws a saved mock as a 1200 by 630 PNG, and `/api/og/site.png` is the card for every other page. The designs are in `src/lib/og/cards.tsx`. Satori lays them out and resvg turns them into pixels, both as Wasm.

- Drawing a card takes more CPU time than the 10 ms per request on Cloudflare's free Workers plan, so production needs the paid plan.
- Cards are cached at the edge for a week with the Cache API, which only works on a custom domain, not on workers.dev.
- Links and card addresses use `PUBLIC_SITE_URL`, so set it to the address people visit.
- After updating a `@fontsource` package, run `uv run scripts/build-og-fonts.py`.

## Analytics

Set `PUBLIC_PLAUSIBLE_DOMAIN` at build time to count `mock_started`, `trade_completed`, `mock_completed`, `mock_shared`, `room_created` and `room_joined` in Plausible. Without it nothing is sent.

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
