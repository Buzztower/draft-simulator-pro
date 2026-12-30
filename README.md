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

### Admin and saved mock tests

The signed-in half of `tests/e2e/admin.spec.ts` and saving a mock need a local Supabase, which needs Docker. Without one, the admin tests are skipped and the simulator test ends at the report in the draft room.

```sh
npm run supabase:start
set -a; eval "$(npm run -s supabase:env)"; set +a
npm run supabase:seed   # runs the pipeline against it
npm run -s supabase:env | grep SECRET > .dev.vars   # the Worker's secrets
npx playwright test e2e/admin e2e/simulator
```

## Simulator

`/simulator` is the setup screen and `/simulator/draft` the draft room. All of a draft's settings, its seed included, are in the draft room URL. The rules, CPU teams, trades and grades are in `src/lib/engine`.

Without a database the simulator runs on `src/lib/simulator/baseline.json`: the seeded draft order, estimated needs and placeholder prospects. `scripts/export-baseline.mjs` rewrites it.

Saving a mock needs two things in the Supabase project:

- Anonymous sign-ins turned on (Authentication, Sign In / Providers). Guests get an anonymous session when their draft ends.
- `SUPABASE_SECRET_KEY` as a Worker secret. The server replays each draft, grades it itself and writes it with that key.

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
