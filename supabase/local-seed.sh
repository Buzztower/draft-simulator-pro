#!/usr/bin/env bash
# Fills the local Supabase by running the pipeline against it.
set -euo pipefail
cd "$(dirname "$0")/../scripts/pipeline"
case "${PUBLIC_SUPABASE_URL:-}" in
  http://127.0.0.1:* | http://localhost:*) ;;
  *) echo "Set the local settings first: see Tests with a database in the README." >&2; exit 1 ;;
esac
for script in seed_2027_baseline compute_trade_curve sync_games_and_order sync_combine compute_gm_grades; do
  uv run python "$script.py"
done
