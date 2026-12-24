#!/usr/bin/env bash
# Put the public demo back to its seed data. Run nightly by
# maraton-parts-demo-reset.timer; can also be run by hand as root.
#
# Visitors are handed an admin password on the portfolio page, so anyone can
# delete products or place orders. This wipes all of it and starts again.
set -euo pipefail

APP_DIR=/srv/maraton-parts/current
ENV_FILE=/etc/maraton-parts/backend.env
APP_USER=maratonparts

[[ $EUID -eq 0 ]] || { echo "Run as root." >&2; exit 1; }
set -a
# shellcheck source=/dev/null
. "$ENV_FILE"
set +a
# shellcheck source=lib/backup-common.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/backup-common.sh"

# The single guard that matters: this script drops the whole database.
if [[ ${DEMO_MODE:-} != "true" ]]; then
  echo "Refusing to reset: DEMO_MODE is not true in $ENV_FILE." >&2
  echo "This would wipe a real shop's orders and customers." >&2
  exit 1
fi

# Left by `maraton clean-demo`: from then on the products in here are the
# shop's own, whatever the timer or DEMO_MODE says.
if [[ -e /etc/maraton-parts/keep-data ]]; then
  echo "Refusing to reset: /etc/maraton-parts/keep-data says this shop's data is real." >&2
  exit 1
fi

# Checked before anything is dropped: without the seed the reset would wipe
# the shop and have nothing to put back.
SEED="$APP_DIR/backend/src/seeds/seed-catalog.ts"
[[ -f $SEED ]] || { echo "Missing $SEED - nothing to reset to." >&2; exit 1; }

# Whatever happens from here, the API comes back up. A reset that failed
# half way used to leave the demo down until someone noticed; this way it
# is at worst an emptier shop until tomorrow's run, and the failure is in
# the journal (journalctl -u maraton-parts-demo-reset).
api_stopped=false
restart_api() {
  if $api_stopped; then
    echo "==> Starting the API"
    systemctl start maraton-parts-api || true
  fi
}
trap restart_api EXIT

# Not while a backup is reading the database this is about to drop.
take_db_lock

echo "==> Stopping the API"
systemctl stop maraton-parts-api
api_stopped=true

# Root connects through the local socket (auth_socket on Ubuntu), so no
# database password is needed here. The application user keeps its grants:
# MySQL stores them by database name, not by the database itself.
echo "==> Recreating database $DB_DATABASE"
mysql -e "DROP DATABASE IF EXISTS \`$DB_DATABASE\`;
          CREATE DATABASE \`$DB_DATABASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

echo "==> Clearing uploaded images"
find "$UPLOAD_DIR" -mindepth 1 -delete 2>/dev/null || true
install -d -o "$APP_USER" -g "$APP_USER" "$UPLOAD_DIR"

echo "==> Migrating and seeding"
runuser -u "$APP_USER" -- bash -c "cd $APP_DIR/backend && set -a && . $ENV_FILE && set +a && npm run migration:run && npm run seed:demo"

echo "==> Demo reset complete."
