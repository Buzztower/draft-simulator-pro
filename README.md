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

## Deploy

Cloudflare Workers Builds deploys `main`: build command `npm run build`, deploy command `npx wrangler deploy`. To deploy by hand, run the command below.

`PUBLIC_*` variables are inlined at build time, so set them before building. Runtime secrets go in with `npx wrangler secret put SUPABASE_SECRET_KEY`.

```sh
npm run deploy
```
