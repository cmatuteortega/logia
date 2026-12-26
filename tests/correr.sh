#!/usr/bin/env bash
# Runs the database and browser tests on the local stack (`npx supabase start`).
# The functions run straight on Deno and Gemini is replaced by tests/gemini-falso.mjs.
set -euo pipefail
cd "$(dirname "$0")/.."
SUPABASE=${SUPABASE:-npx supabase} DENO=${DENO:-npx deno}
eval "$($SUPABASE status -o env 2>/dev/null | grep -E '^(ANON_KEY|SERVICE_ROLE_KEY)=')"
export SB_ANON=$ANON_KEY SB_SERVICE=$SERVICE_ROLE_KEY
export SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=$ANON_KEY SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY
export GEMINI_API_KEY=falsa GEMINI_URL=http://127.0.0.1:9099 AGENTE_SECRETO=local
tmp=$(mktemp -d)
# Each job gets its own process group, or the children npx starts would outlive this script.
set -m
trap 'for g in $(jobs -p); do kill -- -"$g" 2>/dev/null || true; done; rm -rf "$tmp"' EXIT

VITE_SUPABASE_URL=$SUPABASE_URL VITE_SUPABASE_ANON_KEY=$ANON_KEY npx vite build --outDir "$tmp/dist" --logLevel warn
DENO_SERVE_ADDRESS=tcp:127.0.0.1:9001 $DENO run --no-lock --allow-net --allow-env supabase/functions/leer/index.ts &
DENO_SERVE_ADDRESS=tcp:127.0.0.1:9002 $DENO run --no-lock --allow-net --allow-env supabase/functions/agente/index.ts &
npx vite preview --outDir "$tmp/dist" --port 4173 --strictPort --logLevel warn &
for p in 9001 9002 4173; do timeout 30 bash -c "until (echo > /dev/tcp/localhost/$p) 2>/dev/null; do sleep .2; done"; done

# One after the other: the agent's round is global, so they would answer for each other.
node --test tests/reglas.test.mjs tests/base.test.mjs
node tests/e2e.mjs
