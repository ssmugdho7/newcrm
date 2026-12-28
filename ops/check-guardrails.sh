#!/usr/bin/env bash
# Repository guardrails that are cheap to check and expensive to get wrong.
# Runs in CI on every pull request and locally with: bash ops/check-guardrails.sh
# Optional: BASE_REF=origin/main also blocks edits to migrations that already shipped.
set -uo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
failures=0
fail() { printf '✗ %s\n' "$1"; failures=$((failures + 1)); }
pass() { printf '✓ %s\n' "$1"; }

# 1. Secrets and environment files stay out of git.
committed_env="$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -vE '\.env\.example$' || true)"
if [ -n "$committed_env" ]; then fail "Environment files are committed: $committed_env"; else pass "No .env files committed"; fi

key_files="$(git ls-files | grep -E '\.(pem|key|p12|pfx|sqlite)$|id_(rsa|ed25519)$' || true)"
if [ -n "$key_files" ]; then fail "Key or database files are committed: $key_files"; else pass "No key or database files committed"; fi

# 2. The legacy CRM is never a deploy or runtime target.
legacy_refs="$(grep -rnE '(^|[^a-z0-9.-])crm\.justsmartchoice\.com' ops .github/workflows frontend/src frontend/vite.config.ts backend/app backend/config backend/routes 2>/dev/null | grep -v 'check-guardrails.sh' || true)"
if [ -n "$legacy_refs" ]; then fail "Code or deploy config references the legacy crm.justsmartchoice.com:"; printf '%s\n' "$legacy_refs"; else pass "No code or deploy config targets the legacy CRM"; fi

grep -q "scusawco_newcrm" ops/deploy-bluehost.sh && grep -q "https://newcrm.justsmartchoice.com/up" ops/deploy-bluehost.sh \
    && pass "Bluehost deploy is pinned to the new CRM database and host" \
    || fail "ops/deploy-bluehost.sh must check the scusawco_newcrm database and https://newcrm.justsmartchoice.com/up"

grep -q -- "--exclude='.env\*'" ops/deploy-bluehost.sh && grep -q -- "--exclude='/storage'" ops/deploy-bluehost.sh \
    && pass "Bluehost deploy preserves the server .env and storage" \
    || fail "ops/deploy-bluehost.sh must exclude .env* and /storage from the upload"

# 3. Production-safe defaults.
grep -qx 'APP_DEBUG=false' backend/.env.example && grep -qx 'CRM_DEMO_DATA=false' backend/.env.example \
    && pass "backend/.env.example keeps APP_DEBUG and CRM_DEMO_DATA off" \
    || fail "backend/.env.example must set APP_DEBUG=false and CRM_DEMO_DATA=false"

grep -q "isLocal()" backend/database/seeders/LocalDemoSeeder.php \
    && pass "Demo seeder refuses to run outside local" \
    || fail "LocalDemoSeeder must refuse to run outside a local environment"

# 4. Debug leftovers.
debug_php="$(grep -rnE '\b(dd|dump|var_dump|print_r|ray)\(' backend/app backend/routes 2>/dev/null || true)"
if [ -n "$debug_php" ]; then fail "Debug calls in backend code:"; printf '%s\n' "$debug_php"; else pass "No dd()/dump()/var_dump() in backend code"; fi

debug_js="$(grep -rnE 'console\.log\(|debugger;' frontend/src 2>/dev/null || true)"
if [ -n "$debug_js" ]; then fail "Debug calls in frontend code:"; printf '%s\n' "$debug_js"; else pass "No console.log/debugger in frontend code"; fi

# 5. Everything in frontend/ is sent to the browser. The session lives in an HttpOnly cookie that only Laravel reads.
client_leaks="$(grep -rlE "^['\"]use client['\"]" frontend/src 2>/dev/null | xargs -r grep -lE "@/lib/api['\"]" || true)"
if [ -n "$client_leaks" ]; then fail "Client components import the pages' API client (use @/lib/ask-crm or an action): $client_leaks"; else pass "Client components never import the pages' API client"; fi

settings_in_build="$(grep -rnE 'import\.meta\.env\.|process\.env' frontend/src 2>/dev/null | grep -vE 'import\.meta\.env\.(BASE_URL|DEV|PROD)\b' || true)"
if [ -n "$settings_in_build" ]; then fail "The frontend reads settings while it is built, which visitors can then read too. Send them from Laravel:"; printf '%s\n' "$settings_in_build"; else pass "No settings or secrets are built into the frontend"; fi

readable_session="$(grep -rnE 'smart_choice_(session|2fa|visit)\b|(local|session)Storage\.setItem\([^)]*[tT]oken' frontend/src 2>/dev/null || true)"
if [ -n "$readable_session" ]; then fail "Frontend code handles the session itself:"; printf '%s\n' "$readable_session"; else pass "Frontend code never touches the session cookie"; fi

if [ -n "$(git ls-files backend/public/frontend)" ]; then fail "The built frontend (backend/public/frontend) is committed"; else pass "The built frontend is not committed"; fi

# 6. Shipped migrations are append-only.
if [ -n "${BASE_REF:-}" ]; then
    changed="$(git diff --name-status --diff-filter=MDR "$BASE_REF"...HEAD -- backend/database/migrations || true)"
    if [ -n "$changed" ]; then fail "Edited or removed migrations that exist on $BASE_REF. Add a new migration instead:"; printf '%s\n' "$changed"; else pass "Existing migrations untouched (compared with $BASE_REF)"; fi
fi

if [ "$failures" -gt 0 ]; then
    printf '\n%d guardrail check(s) failed.\n' "$failures"
    exit 1
fi
printf '\nAll guardrail checks passed.\n'
