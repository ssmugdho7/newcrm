#!/usr/bin/env bash
# Starts a throwaway copy of the whole CRM (SQLite + synthetic demo data + the built screens, all from Laravel as on
# Bluehost) and runs the browser checks in e2e/. Never points at Bluehost or any real database.
#
#   bash ops/e2e-local.sh            # build the screens, run all browser checks
#   SKIP_BUILD=1 bash ops/e2e-local.sh -g "portal"   # reuse the last build, filter tests
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/crm-e2e.XXXXXX")"
port="${E2E_PORT:-8010}"
server=
cleanup() {
    # The web server's workers are its children.
    if [ -n "$server" ]; then pkill -P "$server" 2>/dev/null || true; kill "$server" 2>/dev/null || true; fi
    rm -rf "$work"
}
trap cleanup EXIT

if [ -z "${SKIP_BUILD:-}" ]; then
    (cd "$root/frontend" && npm run build) >"$work/build.log" 2>&1 || { cat "$work/build.log"; exit 1; }
fi

# 127.0.0.1:9 is a closed port: the browser checks never reach Telegram or Claude. Twilio stays off without its
# account keys; the browser phone check saves made-up ones for a moment. The made-up Google keys show the Google
# button; the browser checks stop before reaching Google.
export APP_ENV=local APP_DEBUG=false CRM_DEMO_DATA=true APP_URL="http://localhost:$port" CRM_FRONTEND_URL="http://localhost:$port" \
    DB_CONNECTION=sqlite DB_DATABASE="$work/e2e.sqlite" DB_URL= \
    DB_BUSY_TIMEOUT=10000 DB_JOURNAL_MODE=wal DB_TRANSACTION_MODE=IMMEDIATE \
    CACHE_STORE=database CACHE_LIMITER=array SESSION_DRIVER=array QUEUE_CONNECTION=sync MAIL_MAILER=array \
    TELEGRAM_API_BASE=http://127.0.0.1:9 ANTHROPIC_API_KEY= ANTHROPIC_API_BASE=http://127.0.0.1:9 \
    TWILIO_BROWSER_ENABLED=true TWILIO_API_KEY_SID=SKe2e TWILIO_API_KEY_SECRET=e2e TWILIO_APPLICATION_SID=APe2e \
    GOOGLE_CLIENT_ID=e2e-test-client.apps.googleusercontent.com GOOGLE_CLIENT_SECRET=e2e
touch "$DB_DATABASE"

cd "$root/backend"
if [ -z "${APP_KEY:-}" ] && ! grep -qE '^APP_KEY=.+' .env 2>/dev/null; then
    export APP_KEY="base64:$(head -c 32 /dev/urandom | base64)"
fi
php artisan migrate --force --seed --no-interaction >/dev/null
# A page asks for several things at once, so several workers answer (and wait for each other when they write, above). Laravel's own router file sends the built files.
cd public
PHP_CLI_SERVER_WORKERS="${E2E_WORKERS:-4}" php -d variables_order=EGPCS -d expose_php=0 -S "localhost:$port" ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php >"$work/server.log" 2>&1 &
server=$!

for _ in $(seq 1 60); do
    if curl -fsS "http://localhost:$port/up" >/dev/null 2>&1; then break; fi
    sleep 1
done

cd "$root/e2e"
[ -d node_modules ] || npm ci --no-audit --no-fund
E2E_BASE_URL="http://localhost:$port" npx playwright test --trace off "$@" || {
    echo "--- Server log ---"; grep -v "Accepted\|Closing\| \[200\]" "$work/server.log" | tail -n 40
    exit 1
}
