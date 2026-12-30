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

### Admin tests

The signed-in half of `tests/e2e/admin.spec.ts` needs a local Supabase, which needs Docker. Without one those tests are skipped.

```sh
npm run supabase:start
set -a; eval "$(npm run -s supabase:env)"; set +a
npm run supabase:seed   # runs the pipeline against it
npx playwright test admin
```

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
