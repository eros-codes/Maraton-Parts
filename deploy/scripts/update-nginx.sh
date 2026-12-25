#!/usr/bin/env bash
# Writes the nginx configuration of the shop and its panel. `maraton update`
# runs it after every release; by hand, as root:
#   sudo maraton nginx
#
# The names come from the API's own settings (FRONTEND_URL and the panel's
# address in CORS_ORIGIN), the certificate from the file nginx already uses,
# or from Let's Encrypt's folder. If nginx does not accept the result, the
# old files are put back. Nothing happens when nothing changed.
# shellcheck disable=SC2016  # $host and the like are nginx's, not bash's
set -euo pipefail

ENV_FILE=${MARATON_PARTS_ENV_FILE:-/etc/maraton-parts/backend.env}
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SRC=$SCRIPT_DIR/../nginx
LIVE=/etc/nginx/sites-available/maraton-parts.conf
ENABLED=/etc/nginx/sites-enabled/maraton-parts.conf
SNIPPETS=/etc/nginx/snippets

fail() { echo "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail "Run as root (sudo)."
setting() { node "$SCRIPT_DIR/lib/envfile.js" get "$ENV_FILE" "$1"; }

shop=$(setting FRONTEND_URL)
shop=${shop#*://}
shop=${shop%%/*}
panel=$(setting CORS_ORIGIN | tr ',' '\n' | sed 's#^ *[a-z]*://##; s#/.*##; s# *$##' | grep -vxF -e "$shop" -e "www.$shop" | head -n 1 || true)
panel=${panel:-admin.$shop}
for name in "$shop" "$panel"; do
  [[ $name =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || fail "'$name' is not a domain - look at FRONTEND_URL and CORS_ORIGIN (sudo maraton env edit)."
done

# The new configuration asks the API for every page. An API from before that
# does not have them, and the shop would show an error instead.
port=$(setting PORT)
type=$(curl -s --noproxy '*' -m 10 -o /dev/null -w '%{http_code} %{content_type}' "http://127.0.0.1:${port:-3000}/seo/page/" || true)
[[ $type == "200 text/html"* ]] ||
  fail "The API does not serve the storefront's pages (answered: $type) - sudo maraton logs api"

covers() { # certificate, name
  openssl x509 -in "$1" -noout -checkhost "$2" 2>/dev/null | grep -q 'does match'
}
cert='' key=''
use_if_covers() {
  if [[ -f ${1:-} && -f ${2:-} ]] && covers "$1" "$shop" && covers "$1" "$panel"; then cert=$1 key=$2; fi
}
if [[ -f $LIVE ]]; then
  use_if_covers \
    "$(sed -nE 's/^\s*ssl_certificate\s+([^;]+);.*/\1/p' "$LIVE" | head -n 1)" \
    "$(sed -nE 's/^\s*ssl_certificate_key\s+([^;]+);.*/\1/p' "$LIVE" | head -n 1)"
fi
[[ -n $cert ]] || use_if_covers "/etc/letsencrypt/live/$shop/fullchain.pem" "/etc/letsencrypt/live/$shop/privkey.pem"
[[ -n $cert ]] || fail "No certificate for both $shop and $panel - sudo maraton domain $shop"

# nginx before 1.25.1 (Ubuntu 24.04 has 1.24) knows HTTP/2 only as a word on
# the listen line; later ones warn about that and want a line of its own.
version=$(nginx -v 2>&1 | sed -E 's#.*/([0-9.]+).*#\1#')
h2_listen='' h2_line=''
if [[ $(printf '%s\n1.25.1\n' "$version" | sort -V | head -n 1) == 1.25.1 ]]; then
  h2_line='\n\1http2 on;'
else
  h2_listen=' http2'
fi
tls="ssl_certificate $cert;\n\1ssl_certificate_key $key;"
if [[ -f /etc/letsencrypt/options-ssl-nginx.conf ]]; then
  tls+='\n\1include /etc/letsencrypt/options-ssl-nginx.conf;'
else
  # Ubuntu's own nginx.conf still allows TLS 1.0 and 1.1.
  tls+='\n\1ssl_protocols TLSv1.2 TLSv1.3;\n\1ssl_session_cache shared:maraton_parts_tls:5m;\n\1ssl_session_tickets off;'
fi

# Certbot renews the certificate on disk by itself, but nginx goes on
# showing the one it read when it started - until that one expires, months
# after everything looked fine.
if [[ -d /etc/letsencrypt ]]; then
  hook=/etc/letsencrypt/renewal-hooks/deploy/maraton-parts-nginx.sh
  if [[ ! -f $hook ]]; then
    install -d "$(dirname "$hook")"
    printf '#!/bin/sh\n# A renewed certificate is only used after a reload. (deploy/scripts/update-nginx.sh)\nnginx -t -q && systemctl reload nginx\n' >"$hook"
    chmod 755 "$hook"
  fi
fi
www=''
covers "$cert" "www.$shop" && www="www.$shop"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
{
  # The panel's name holds the shop's, so it is replaced first.
  sed -E \
    -e "s#admin\.shop\.aboutarvin\.ir#@PANEL@#g; s#shop\.aboutarvin\.ir#$shop#g; s#@PANEL@#$panel#g" \
    -e "s#^(\s*)listen 80;#\1listen 443 ssl$h2_listen;$h2_line\n\1$tls#" \
    "$SRC/maraton-parts.conf"
  printf '\n# Everything arriving over HTTP goes to HTTPS.\nserver {\n    listen 80;\n    server_name %s %s%s;\n    server_tokens off;\n    access_log /var/log/nginx/maraton-parts.access.log maraton_parts;\n    return 301 https://$host$request_uri;\n}\n' \
    "$shop" "$panel" "${www:+ $www}"
  if [[ -n $www ]]; then
    printf '\n# One address for the shop.\nserver {\n    listen 443 ssl%s;\n    ssl_certificate %s;\n    ssl_certificate_key %s;\n    server_name %s;\n    server_tokens off;\n    access_log /var/log/nginx/maraton-parts.access.log maraton_parts;\n    return 301 https://%s$request_uri;\n}\n' \
      "$h2_listen" "$cert" "$key" "$www" "$shop"
  fi
} >"$work/maraton-parts.conf"

if [[ -e $ENABLED ]] && cmp -s "$work/maraton-parts.conf" "$LIVE" &&
  cmp -s "$SRC/maraton-parts-common.conf" "$SNIPPETS/maraton-parts-common.conf" &&
  cmp -s "$SRC/maraton-parts-headers.conf" "$SNIPPETS/maraton-parts-headers.conf"; then
  echo "    nginx is already up to date."
  exit 0
fi

backup=$(mktemp -d /root/nginx-maraton-parts.XXXXXX)
files=("$LIVE" "$SNIPPETS/maraton-parts-common.conf" "$SNIPPETS/maraton-parts-headers.conf")
for file in "${files[@]}"; do [[ -f $file ]] && cp -a "$file" "$backup/"; done
had_link=false
[[ -e $ENABLED ]] && had_link=true

put_back() {
  for file in "${files[@]}"; do
    if [[ -f $backup/$(basename "$file") ]]; then cp -a "$backup/$(basename "$file")" "$file"; else rm -f "$file"; fi
  done
  $had_link || rm -f "$ENABLED"
}

cat "$work/maraton-parts.conf" >"$LIVE"
cp "$SRC"/maraton-parts-common.conf "$SRC"/maraton-parts-headers.conf "$SNIPPETS/"
$had_link || ln -sfn "$LIVE" "$ENABLED"
if ! nginx -t 2>"$work/errors"; then
  cat "$work/errors" >&2
  put_back
  fail "nginx refused the new configuration; the old one is back and still running."
fi
if ! systemctl reload nginx; then
  put_back
  fail "nginx did not reload, so the old files are back - sudo systemctl status nginx"
fi
echo "    nginx updated: https://$shop, https://$panel${www:+, $www -> $shop} (the old files are in $backup)"
