#!/usr/bin/env bash
set -euo pipefail

# Deploy only the new CRM to its isolated Bluehost virtual host.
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

rsync -a --exclude='.env*' --exclude='/vendor' --exclude='/storage' \
    --exclude='/node_modules' --exclude='/tests' --exclude='*.sqlite' \
    --exclude='/bootstrap/cache/*.php' --exclude='/.phpunit.result.cache' "$root/backend/" "$stage/"
install -m 644 "$root/ops/bluehost-index.php" "$stage/public/bluehost-index.php"
(
    cd "$stage"
    composer install --no-dev --prefer-dist --no-interaction --no-progress --optimize-autoloader --no-scripts
)
ssh "${ssh_options[@]}" -o ControlMaster=yes -o ControlPersist=600 -o ServerAliveInterval=15 -fN "$target"
ssh "${ssh_options[@]}" "$target" "umask 077; test -f ~/newcrm-api/.env && mkdir ~/newcrm-api/releases/$release"
rsync -az -e "ssh -i $HOME/.ssh/id_ed25519 -o BatchMode=yes -o ConnectTimeout=10 -o ControlPath=$control/ssh" "$stage/" "$target:newcrm-api/releases/$release/"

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

"$phpbin" artisan migrate --force --no-interaction
"$phpbin" artisan config:cache
"$phpbin" artisan route:cache
ln -s "$app" "$root/.$release"
mv -Tf "$root/.$release" "$root/current"
if [ ! -e "$web/index.php" ]; then
    install -m 644 public/bluehost-index.php "$web/index.php"
    install -m 644 public/.htaccess "$web/.htaccess"
fi
printf 'Activated %s (previous %s)\n' "$release" "${previous##*/}"
REMOTE

curl -fsS --max-time 12 https://newcrm.justsmartchoice.com/up -o /dev/null
curl -fsS --max-time 12 https://newcrm.justsmartchoice.com/api/v1/public/appearance -o /dev/null
printf '%s\n' 'Public health and appearance checks passed.'
