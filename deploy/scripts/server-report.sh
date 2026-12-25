#!/usr/bin/env bash
# How is this server itself set up? SSH, firewall, updates, what listens on
# the network, and what else lives here next to the shop.
#
# Only reads: it changes, installs and restarts nothing. It prints no
# password, key or setting's value, and hides the addresses of visitors, so
# the output can be shown to whoever helps you. Works before the shop is
# installed too - from your own computer:
#   ssh <user>@<server> sudo bash -s < deploy/scripts/server-report.sh
# or on a server that has the shop:
#   sudo maraton report
set -uo pipefail
export LC_ALL=C PATH=$PATH:/usr/sbin:/sbin
[[ $EUID -eq 0 ]] || { echo "Run as root (sudo)." >&2; exit 1; }

part() { printf '\n== %s\n' "$*"; }
has() { command -v "$1" >/dev/null 2>&1; }
# Public addresses become x.x.x.x; private and loopback ones say something.
hide() { sed -E 's/\b0\.0\.0\.0\b/ANY/g; s/\b(127|10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.([0-9.]+)/\1_\3/g; s/\b[0-9]{1,3}(\.[0-9]{1,3}){3}\b/x.x.x.x/g; s/\b(127|10|192\.168|172\.[0-9]+)_/\1./g'; }
state() { printf '%-22s %s\n' "$1" "$(systemctl is-active "$1" 2>/dev/null || true)"; }

part "system"
. /etc/os-release && echo "$PRETTY_NAME, kernel $(uname -r), up $(uptime -p 2>/dev/null | sed 's/^up //')"
free -m | awk 'NR == 2 { print "memory " $2 " MB, free " $7 } NR == 3 { print "swap " $2 " MB" }'
df -h / | awk 'NR == 2 { print "disk " $2 ", free " $4 }'
echo "time zone $(cat /etc/timezone 2>/dev/null), clock synchronised: $(timedatectl show -p NTPSynchronized --value 2>/dev/null)"
[[ -e /var/run/reboot-required ]] && echo "!! an update waits for a restart"

part "updates"
apt-config dump 2>/dev/null | grep -E 'Periodic::(Unattended-Upgrade|Update-Package-Lists) ' || echo "!! automatic updates are not configured"
has apt-get && echo "waiting: $(apt-get -s -o Debug::NoLocking=true upgrade 2>/dev/null | grep -c '^Inst'), of them security: $(apt-get -s -o Debug::NoLocking=true upgrade 2>/dev/null | grep '^Inst' | grep -ci security)"

part "SSH"
if has sshd; then
  { sshd -T 2>/dev/null || echo "port ?  (sshd did not show its settings)"; } | grep -E '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|permitemptypasswords|maxauthtries|x11forwarding|allowusers|allowgroups) '
fi
while IFS=: read -r user _ uid _ _ home shell; do
  [[ $uid -eq 0 || $uid -ge 1000 ]] && [[ $shell != *nologin && $shell != *false ]] || continue
  keys=$(grep -cE '^[^#]' "$home/.ssh/authorized_keys" 2>/dev/null)
  password=$(passwd -S "$user" 2>/dev/null | awk '{ print ($2 == "P" ? "has a password" : "no password") }')
  echo "account $user: uid $uid, ${keys:-0} SSH key(s), $password, groups $(id -nG "$user" | tr ' ' ',')"
done </etc/passwd
echo "sudo without a password: $(grep -rhE '^[^#].*NOPASSWD' /etc/sudoers /etc/sudoers.d 2>/dev/null | awk '{ print $1 }' | sort -u | tr '\n' ' ')"
echo "failed sign-ins in 24 hours: $(journalctl -t sshd --since -24h --no-pager -q 2>/dev/null | grep -cE 'Failed password|Invalid user')"
echo "accepted in 7 days, by account and way: $(journalctl -t sshd --since -7d --no-pager -q 2>/dev/null | grep -oE 'Accepted [a-z-]+ for [^ ]+' | sort | uniq -c | tr -s ' \n' ' ')"

part "firewall"
if has ufw; then ufw status verbose | hide; else echo "ufw is not installed"; fi
has nft && echo "nftables rules: $(nft list ruleset 2>/dev/null | grep -cE '^\s+(ip|tcp|udp|ct|iif|meta|counter)')"
state fail2ban
has fail2ban-client && fail2ban-client status 2>/dev/null | tail -n 1

part "listening on the network (address:port, program)"
ss -Hltunp 2>/dev/null | awk '{ match($0, /\(\("[^"]+/); print $1, $5, substr($0, RSTART + 3, RLENGTH - 3) }' | sort -u | hide

part "services"
for unit in nginx apache2 mysql mariadb postgresql redis-server docker certbot.timer unattended-upgrades; do
  [[ $(systemctl show -p LoadState --value "$unit" 2>/dev/null) == loaded ]] && state "$unit"
done
echo "own units: $(find /etc/systemd/system -maxdepth 1 -type f \( -name '*.service' -o -name '*.timer' \) -printf '%f ' 2>/dev/null)"
find /etc/systemd/system -maxdepth 1 -type f -name '*.service' -printf '%f\n' 2>/dev/null | while read -r unit; do
  echo "  $unit: user $(systemctl show -p User --value "$unit" | grep . || echo ROOT), $(systemctl is-active "$unit"), protection $(systemctl show -p ProtectSystem --value "$unit")"
done
has docker && docker ps --format '  container {{.Names}}: {{.Ports}}' 2>/dev/null | hide
echo "scheduled by cron: $(find /etc/cron.d /etc/cron.daily /var/spool/cron -type f ! -name '.placeholder' -printf '%f ' 2>/dev/null)"

part "web sites in nginx"
if has nginx; then
  nginx -v 2>&1
  nginx -T 2>/dev/null | grep -E '^\s*(server_name|listen|root|proxy_pass|ssl_protocols|server_tokens|autoindex)\s' | sed -E 's/^\s+/  /' | sort | uniq -c | hide
fi

part "databases"
if has mysql; then
  mysql -N -B -e "SELECT CONCAT('mysql ', VERSION(), ', listens on ', @@bind_address); SELECT CONCAT('account ', user, '@', host, IF(super_priv = 'Y', '  SUPER', ''), IF(authentication_string = '' AND plugin <> 'auth_socket' AND account_locked = 'N', '  !! NO PASSWORD', '')) FROM mysql.user WHERE user NOT LIKE 'mysql.%'; SELECT CONCAT('database ', schema_name) FROM information_schema.schemata WHERE schema_name NOT IN ('mysql', 'sys', 'information_schema', 'performance_schema')" 2>/dev/null || echo "mysql did not answer to root"
fi

part "files others can read or change"
echo "settings files (.env) and who may read them:"
find /srv /var/www /opt /home /root /etc -xdev \( -name node_modules -o -name proc \) -prune -o -type f \( -name '.env' -o -name '.env.*' -o -name '*.env' \) ! -name '*.example' -printf '  %M %u:%g %p\n' 2>/dev/null | head -n 30
echo "changeable by everybody:"
find /srv /var/www /opt /etc /usr/local -xdev -name node_modules -prune -o \( -type f -o -type d \) -perm -0002 ! -perm -1000 -printf '  %M %u %p\n' 2>/dev/null | head -n 15
echo "folders of the projects:"
find /srv /var/www /opt /home -mindepth 1 -maxdepth 2 -type d ! -name '.*' -printf '  %M %u:%g %p\n' 2>/dev/null | head -n 30

part "end - nothing was changed"
