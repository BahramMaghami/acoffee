#!/bin/bash
set -euo pipefail
umask 077
export LC_ALL=C
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=zpbanyft_acoffeeapp
export PGDATABASE=zpbanyft_acoffee_live PGCONNECT_TIMEOUT=10
unset PGPASSWORD PGSERVICE PGHOSTADDR
project=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
root="$HOME/acoffee-db-daily"
export PGPASSFILE="$root/.pgpass"
mkdir -p "$root"
chmod 700 "$root"
cd "$root"
work=
cleanup() {
  if [[ -n "$work" ]]; then
    rm -f -- "$work/credentials" "$work/database.dump" "$work/SHA256SUMS"
    rmdir "$work"
  fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
exec 8>.backup.lock
flock -n 8 || { echo 'Backup already running' >&2; exit 1; }
case ${1:-} in
  --setup)
    work=$(mktemp -d .pending.XXXXXXXX)
    IFS= read -rs -p 'Database password: ' password
    echo
    [[ -n "$password" ]]
    escaped=${password//\\/\\\\}
    escaped=${escaped//:/\\:}
    printf '%s:%s:%s:%s:%s\n' "$PGHOST" "$PGPORT" "$PGDATABASE" "$PGUSER" "$escaped" > "$work/credentials"
    unset password escaped
    PGPASSFILE="$root/$work/credentials" psql -X -w -v ON_ERROR_STOP=1 -c 'SELECT current_database(), current_user, count(*) AS products FROM public."Product";'
    mv "$work/credentials" "$PGPASSFILE"
    echo 'Connection verified. Private password file installed.'
    exit 0 ;;
  --run) ;;
  *) echo 'Use --setup or --run' >&2; exit 2 ;;
esac
trap 'echo "Backup failed at line $LINENO" >&2' ERR
test -s "$PGPASSFILE"
day=$(date +%F)
if [[ -d "$day" ]]; then
  (cd "$day" && sha256sum -c SHA256SUMS)
  echo "Already backed up: $day"
  exit 0
fi
mkdir -p "$project/tmp"
exec 9>"$project/tmp/deploy.lock"
flock -n 9 || { echo 'Skipped: deployment or payment cron active' >&2; exit 1; }
usage=$(ps -u "$UID" -o nlwp=,rss= | awk '{t+=$1; m+=$2} END {print t+0,m+0}')
read -r threads rss <<< "$usage"
if (( threads < 1 || threads >= 50 || rss >= 1048576 )); then
  echo 'Skipped: account busy or usage unavailable' >&2
  exit 1
fi
work=$(mktemp -d .pending.XXXXXXXX)
timeout -k 5s 180s nice -n 10 pg_dump -w -Fc -Z 1 --lock-wait-timeout=5s -f "$work/database.dump"
timeout -k 5s 90s nice -n 10 pg_restore -f /dev/null "$work/database.dump"
pg_restore -l "$work/database.dump" | grep -E ' TABLE DATA public (Product|User|Order) ' | awk 'END {exit NR!=3}'
(cd "$work" && sha256sum database.dump > SHA256SUMS && sha256sum -c SHA256SUMS)
mv -T "$work" "$day"
work=
echo "Verified $root/$day/database.dump"
copies=()
for dir in 20[0-9][0-9]-[01][0-9]-[0-3][0-9]; do
  if [[ -d "$dir" && ! -L "$dir" && -f "$dir/SHA256SUMS" && -f "$dir/database.dump" ]]; then
    copies+=("$dir")
  fi
done
for ((i=0; i<${#copies[@]}-7; i++)); do
  old=${copies[i]}
  [[ "$old" < "$day" ]] || continue
  rm -- "$old/database.dump" "$old/SHA256SUMS"
  rmdir "$old"
done
