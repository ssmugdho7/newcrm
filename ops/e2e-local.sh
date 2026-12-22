#!/usr/bin/env bash
# Starts a throwaway stack (SQLite + synthetic demo data + production Next.js build) and runs the
# browser checks in e2e/. Never points at Bluehost, Netlify or any real database.
#
#   bash ops/e2e-local.sh            # build frontend, run all browser checks
#   SKIP_BUILD=1 bash ops/e2e-local.sh -g "portal"   # reuse the last build, filter tests
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/crm-e2e.XXXXXX")"
api_port="${E2E_API_PORT:-8010}"
web_port="${E2E_WEB_PORT:-3100}"
pids=()
cleanup() {
    for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
    rm -rf "$work"
}
trap cleanup EXIT

# 127.0.0.1:9 is a closed port: the browser checks never reach Telegram or Claude. Twilio stays off without its
# account keys; the browser phone check saves made-up ones for a moment.
export APP_ENV=local APP_DEBUG=false CRM_DEMO_DATA=true \
    DB_CONNECTION=sqlite DB_DATABASE="$work/e2e.sqlite" DB_URL= \
    CACHE_STORE=array SESSION_DRIVER=array QUEUE_CONNECTION=sync MAIL_MAILER=array \
    TELEGRAM_API_BASE=http://127.0.0.1:9 ANTHROPIC_API_KEY= ANTHROPIC_API_BASE=http://127.0.0.1:9 \
    TWILIO_BROWSER_ENABLED=true TWILIO_API_KEY_SID=SKe2e TWILIO_API_KEY_SECRET=e2e TWILIO_APPLICATION_SID=APe2e
touch "$DB_DATABASE"

cd "$root/backend"
if [ -z "${APP_KEY:-}" ] && ! grep -qE '^APP_KEY=.+' .env 2>/dev/null; then
    export APP_KEY="base64:$(head -c 32 /dev/urandom | base64)"
fi
php artisan migrate --force --seed --no-interaction >/dev/null
# --no-reload keeps the exported SQLite settings; without it serve reloads backend/.env when one exists.
php artisan serve --no-reload --host=127.0.0.1 --port="$api_port" >"$work/api.log" 2>&1 &
pids+=($!)

cd "$root/frontend"
export CRM_API_ORIGIN="http://127.0.0.1:$api_port"
# A fake client id shows the Google button; the browser checks stop before reaching Google.
export GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-e2e-test-client.apps.googleusercontent.com}"
if [ -z "${SKIP_BUILD:-}" ]; then npm run build >"$work/build.log" 2>&1 || { cat "$work/build.log"; exit 1; }; fi
npx next start --hostname localhost --port "$web_port" >"$work/web.log" 2>&1 &
pids+=($!)

for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:$api_port/up" >/dev/null 2>&1 && curl -fsS "http://localhost:$web_port/sign-in" >/dev/null 2>&1; then break; fi
    sleep 1
done

cd "$root/e2e"
[ -d node_modules ] || npm ci --no-audit --no-fund
E2E_BASE_URL="http://localhost:$web_port" npx playwright test --trace off "$@" || {
    echo "--- API log ---"; tail -n 40 "$work/api.log"
    echo "--- Web log ---"; tail -n 40 "$work/web.log"
    exit 1
}
