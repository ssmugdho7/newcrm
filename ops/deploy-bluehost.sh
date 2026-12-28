#!/usr/bin/env bash
set -euo pipefail

# Deploy only the new CRM, the Laravel application and the screens it serves, to its isolated Bluehost virtual host.
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
target=scusawco@162.144.17.232
release="release-$(date -u +%Y%m%d-%H%M%S)"
stage="$(mktemp -d "${TMPDIR:-/tmp}/smart-choice-bluehost.XXXXXX")"
# Bluehost drops SSH connections opened close together, so every step shares one. /tmp keeps the socket path short.
control="$(mktemp -d /tmp/crm-deploy.XXXXXX)"
ssh_options=(-i "$HOME/.ssh/id_ed25519" -o BatchMode=yes -o ConnectTimeout=10 -o ControlPath="$control/ssh")
cleanup() {
    ssh "${ssh_options[@]}" -O exit "$target" 2>/dev/null || true
    find "$stage" "$control" -depth -delete
}
trap cleanup EXIT

# The screens are plain files: Bluehost has no Node.js, so they are built here.
(
    cd "$root/frontend"
    npm ci --no-audit --no-fund
    npm run build
    node scripts/compress.mjs
)
screens="$root/backend/public/frontend"
test -s "$screens/index.html" && test -s "$screens/pages.json"
chmod -R u=rwX,go=rX "$screens"

rsync -a --exclude='.env*' --exclude='/vendor' --exclude='/storage' \
    --exclude='/node_modules' --exclude='/tests' --exclude='*.sqlite' \
    --exclude='/bootstrap/cache/*.php' --exclude='/.phpunit.result.cache' --exclude='/public/frontend' "$root/backend/" "$stage/"
# These two name the files of this build. They stay with the release, so application and screens change at the same moment.
install -d "$stage/public/frontend"
install -p -m 644 "$screens/index.html" "$screens/pages.json" "$stage/public/frontend/"
install -m 644 "$root/ops/bluehost-index.php" "$stage/public/bluehost-index.php"
(
    cd "$stage"
    composer install --no-dev --prefer-dist --no-interaction --no-progress --optimize-autoloader --no-scripts
)
ssh "${ssh_options[@]}" -o ControlMaster=yes -o ControlPersist=600 -o ServerAliveInterval=15 -fN "$target"
ssh "${ssh_options[@]}" "$target" "umask 077; test -f ~/newcrm-api/.env && mkdir ~/newcrm-api/releases/$release"
upload=(-e "ssh -i $HOME/.ssh/id_ed25519 -o BatchMode=yes -o ConnectTimeout=10 -o ControlPath=$control/ssh")
rsync -az "${upload[@]}" "$stage/" "$target:newcrm-api/releases/$release/"
# The other files go next to those of earlier builds, which open tabs still use.
rsync -az --exclude='/index.html' --exclude='/pages.json' "${upload[@]}" "$screens/" "$target:public_html/newcrm/frontend/"

ssh "${ssh_options[@]}" "$target" "bash -s -- $release" <<'REMOTE'
set -euo pipefail
umask 077
release="$1"
root="$HOME/newcrm-api"
app="$root/releases/$release"
web="$HOME/public_html/newcrm"
phpbin=/opt/cpanel/ea-php83/root/usr/bin/php

test -d "$web"
test -f "$root/.env"
exec 9>"$root/deployment.lock"
flock -n 9
mkdir -p "$root/storage/app/private" "$root/storage/framework/cache/data" "$root/storage/framework/sessions" "$root/storage/framework/views" "$root/storage/logs" "$root/backups"
previous="$(readlink "$root/current" || true)"
cd "$app"
ln -s "$root/.env" .env
ln -s "$root/storage" storage
"$phpbin" artisan package:discover --no-interaction

if [ -n "$previous" ]; then
    # Read credentials from Laravel on the host and pass them to mysqldump in a private option file.
    db_options="$(mktemp "$root/.db-options.XXXXXX")"
    trap 'unlink "$db_options"' EXIT
    "$phpbin" > "$db_options" <<'PHP'
<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$config = config('database.connections.mysql');
if ($config['database'] !== 'scusawco_newcrm') {
    fwrite(STDERR, "Wrong database target\n");
    exit(1);
}
echo "[client]\n";
foreach (['host'=>'host', 'user'=>'username', 'password'=>'password', 'port'=>'port'] as $option => $key) {
    echo $option, '="', addcslashes((string) $config[$key], "\\\"\n\r"), '"', "\n";
}
PHP
    backup="$root/backups/$release.sql.gz"
    mysqldump --defaults-extra-file="$db_options" --default-character-set=utf8mb4 --single-transaction --quick --no-tablespaces \
        --skip-lock-tables scusawco_newcrm | gzip -c > "$backup"
    gzip -t "$backup"
    printf 'Private database backup created at %s\n' "$backup"
fi

# The web server's rules. cPanel keeps its choice of the PHP version at the end of the same file.
rules="$web/.htaccess"
if [ -e "$rules" ]; then
    install -m 600 "$rules" "$root/backups/$release.htaccess"
    { cat public/.htaccess; echo; sed -n '/^# php -- BEGIN cPanel-generated handler/,/^# php -- END cPanel-generated handler/p' "$rules"; } > "$web/.htaccess.new"
    grep -q 'END cPanel-generated handler' "$web/.htaccess.new"
    chmod 644 "$web/.htaccess.new"
    mv -f "$web/.htaccess.new" "$rules"
    if [ "$(curl -s --max-time 20 -o /dev/null -w '%{http_code}' https://newcrm.justsmartchoice.com/up)" != 200 ]; then
        install -m 644 "$root/backups/$release.htaccess" "$rules"
        echo 'The new .htaccess did not work. The one before is back, and nothing else changed.' >&2
        exit 1
    fi
fi

"$phpbin" artisan migrate --force --no-interaction
"$phpbin" artisan config:cache
"$phpbin" artisan route:cache
ln -s "$app" "$root/.$release"
mv -Tf "$root/.$release" "$root/current"
if [ ! -e "$web/index.php" ]; then
    install -m 644 public/bluehost-index.php "$web/index.php"
    install -m 644 public/.htaccess "$web/.htaccess"
fi
# Files of old builds go after two weeks. Those of the build before this one stay in any case.
before="$previous/public/frontend/index.html"
if [ -n "$previous" ] && [ -f "$before" ]; then
    find "$web/frontend" -type f -mtime +14 ! -newermt "@$(($(stat -c %Y "$before") - 1))" -delete
    find "$web/frontend" -mindepth 1 -type d -empty -delete
fi
printf 'Activated %s (previous %s)\n' "$release" "${previous##*/}"
REMOTE

curl -fsS --max-time 12 https://newcrm.justsmartchoice.com/up -o /dev/null
curl -fsS --max-time 12 https://newcrm.justsmartchoice.com/api/v1/public/appearance -o /dev/null
printf '%s\n' 'Public health and appearance checks passed.'
# PHP on the server remembers for up to two minutes where "current" pointed. Until then some answers come from the release before.
script=''
for _ in $(seq 1 30); do
    page="$(curl -sS --max-time 12 https://newcrm.justsmartchoice.com/sign-in || true)"
    script="$(grep -oE 'id="crm-pages" href="[^"]+' <<< "$page" | cut -d'"' -f4 || true)"
    if [ -n "$script" ] && grep -qF "$script" "$screens/index.html"; then break; fi
    script=''
    sleep 5
done
test -n "$script"
answer="$(curl -fsS --max-time 12 -D - -o /dev/null -H 'Accept-Encoding: br' "https://newcrm.justsmartchoice.com$script" | tr -d '\r')"
grep -qi '^content-type: text/javascript' <<< "$answer" && grep -qi '^content-encoding: br' <<< "$answer" && grep -qi '^cache-control:.*immutable' <<< "$answer"
printf '%s\n' 'The sign-in page and its files are the new ones.'
