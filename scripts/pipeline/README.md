# Data pipeline

Python 3.12 project managed with [uv](https://docs.astral.sh/uv/). NFL data comes from [nflverse](https://github.com/nflverse) (CC BY 4.0) and college stats from [CollegeFootballData.com](https://collegefootballdata.com).

| Script | What it does | Schedule (UTC) |
|---|---|---|
| `seed_2027_baseline.py` | Teams, starting needs, known trades, placeholder board. Never overwrites edits. | By hand, once |
| `sync_games_and_order.py` | Games, then the projected draft order with trades and extra picks | Every 30 min on game days, daily otherwise |
| `compute_trade_curve.py` | Fits the trade value curve | Monthly |
| `sync_combine.py` | Combine results and an athleticism score | Daily around the combine, weekly otherwise |
| `sync_draft_results.py` | The real draft, for `/admin/draft-night` to check our entries against | Daily, April 30 to May 10 |
| `seed_gm_tenures.py` | Checks and loads `data/gm_tenures.csv` | With the GM grades |
| `compute_gm_grades.py` | Older drafts, GM grades and report cards | Weekly |
| `regrade_saved_mocks.py` | Grades saved mocks again after 1, 2 and 3 seasons | Weekly |
| `sync_cfbd_prospects.py` | College season stats for prospects on the board | Weekly |

```sh
cd scripts/pipeline
uv sync
uv run python sync_games_and_order.py --dry-run   # needs no database
uv run python -m pytest && uv run ruff check .
```

Real runs need `PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`. College stats also need `CFBD_API_KEY`.

## Turning on the schedule

`.github/workflows/data-sync.yml` skips every scheduled run until the repository has these under Settings, Secrets and variables, Actions:

- Variable `PUBLIC_SUPABASE_URL`
- Secret `SUPABASE_SECRET_KEY`
- Secret `CFBD_API_KEY` (optional: college stats stay off without it)

Then run the `Data sync` workflow by hand with `seed_2027_baseline` and dry run off.

## Things to know

- nflverse had no 2027 combine or draft rows on December 30, 2026. Once a real board is loaded, `sync_combine.py` lists players who tested but are not on it.
- `draft_order.py` has a TypeScript twin, `src/lib/engine/draftOrder.ts`. After a rule change, update both and run `uv run python -m tests.make_fixtures`.
- `compute_trade_curve.py --write-engine` updates the copy of the curve the app ships with.
- Ties that only net touchdowns or a coin toss can settle are put in code order, and the pick's note says so.
- Forfeited picks are not modeled. None are known for 2027.
