#!/usr/bin/env bash
# Applies every migration to a disposable Postgres (15 or newer), then checks RLS behaviour.
# Usage: TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to an empty, disposable database}"
export PGOPTIONS='-c client_min_messages=notice'
run() { psql "$TEST_DATABASE_URL" -X -q -t -v ON_ERROR_STOP=1 "$@"; }

run -f tests/00_supabase_stub.sql
for migration in migrations/*.sql; do
  echo "Applying $migration"
  run --single-transaction -f "$migration"
done
for checks in tests/[1-9]0_*.sql; do
  run -f "$checks" 2>&1 | sed -n 's/.*NOTICE:  //p; /ERROR/p'
done
echo "Database checks passed"
