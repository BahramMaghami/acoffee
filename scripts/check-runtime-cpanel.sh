#!/bin/bash
# Run with bash, in the activated cPanel Node environment, while the app is stopped.
set -euo pipefail
cd "$(dirname "$0")/.."
test -s .next/BUILD_ID || { echo 'Missing production build'; exit 1; }
command -v timeout >/dev/null
command -v taskset >/dev/null
usage=$(ps -u "$UID" -o nlwp=,comm= | awk '{n+=$1; if ($2 ~ /^(lsnode|node|next-server|next-build)/) busy=1} END {print n+0, busy+0}')
read -r threads busy <<< "$usage"
echo "Account threads before probe: $threads"
if (( threads > 20 || busy )); then
  echo 'Account busy. Skipping probe.'
  exit 1
fi
(
  # Limit only this probe and descendants. Linux counts threads across the UID.
  ulimit -c 0
  ulimit -u 48
  export NODE_ENV=production NODE_OPTIONS=--v8-pool-size=2
  export UV_THREADPOOL_SIZE=2 RAYON_NUM_THREADS=2 VIPS_CONCURRENCY=1
  export NEXT_TELEMETRY_DISABLED=1
  if [[ ${1:-} == --requests ]]; then
    timeout -k 3s 30s node server-cpanel.cjs --probe
    exit 0
  fi
  timeout -k 3s 30s taskset -c 0,1 node <<'NODE'
const fs = require('node:fs')
function sample(stage) {
  const status = fs.readFileSync('/proc/self/status', 'utf8')
  const threads = Number(status.match(/^Threads:\s+(\d+)/m)[1])
  const rssMiB = Math.round(process.memoryUsage().rss / 1048576)
  console.log({stage, threads, rssMiB, cpus: require('node:os').availableParallelism()})
}
async function probe() {
  sample('node')
  const app = require('next')({dev: false, dir: process.cwd()})
  sample('next')
  await app.prepare()
  sample('ready')
  await app.close()
}
probe().catch(() => {
  console.error('Startup probe failed')
  process.exitCode = 1
})
NODE
)
