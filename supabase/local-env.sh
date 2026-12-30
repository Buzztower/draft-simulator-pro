#!/usr/bin/env bash
# Prints the local Supabase settings the site, pipeline and admin tests read.
set -euo pipefail
status=$(npx supabase status -o env 2>/dev/null)
value() { sed -n "s/^$1=\"\(.*\)\"$/\1/p" <<<"$status"; }
echo "PUBLIC_SUPABASE_URL=$(value API_URL)"
echo "PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(value PUBLISHABLE_KEY)"
echo "SUPABASE_SECRET_KEY=$(value SECRET_KEY)"
echo "E2E_MAIL_URL=$(value MAILPIT_URL)"
