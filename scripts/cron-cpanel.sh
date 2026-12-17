#!/bin/bash
set -eo pipefail
umask 077
mode=${1:---dry-run}
[[ $# -le 1 && ( "$mode" == --dry-run || "$mode" == --live ) ]] || exit 2
cd /home/zpbanyft/repositories/acoffee
mkdir -p tmp
exec 8>tmp/payments-cron.lock
flock -n 8 || exit 0
exec 9>tmp/deploy.lock
flock -n 9 || exit 0
log="$HOME/acoffee-payments-cron.log"
if [[ "$mode" == --live ]]; then
  if [[ -f "$log" ]] && (( $(stat -c %s "$log") >= 262144 )); then
    mv -f "$log" "$log.1"
  fi
  exec >>"$log" 2>&1
fi
date -Is
usage=$(ps -u "$UID" -o nlwp=,rss= | awk '{t+=$1; m+=$2} END {print t+0,m+0}')
read -r threads rss <<< "$usage"
[[ "$threads" =~ ^[0-9]+$ && "$rss" =~ ^[0-9]+$ && "$threads" -gt 0 ]] || exit 1
echo "Before cron: threads=$threads rssKiB=$rss"
if (( threads >= 50 || rss >= 1048576 )); then
  echo 'Skipped: account busy'
  exit 0
fi
ulimit -c 0
ulimit -u 80
export NODE_ENV=production NODE_OPTIONS=--v8-pool-size=2
export UV_THREADPOOL_SIZE=2 RAYON_NUM_THREADS=2
timeout -k 15s 150s taskset -c 0,1 /home/zpbanyft/nodevenv/repositories/acoffee/22/bin/node \
  --conditions=react-server --import tsx scripts/reconcile-payments.ts "$mode" --cpanel ||
  { rc=$?; echo "Cron failed: $rc"; exit "$rc"; }
