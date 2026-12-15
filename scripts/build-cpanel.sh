#!/bin/bash
# Run inside the Node.js environment activated by cPanel.
set -euo pipefail

APP_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_ROOT"

# CPU IDs are host-specific. 0,1 were verified on nphost7.
BUILD_CPUS="${ACOFFEE_BUILD_CPUS:-0,1}"
command -v taskset >/dev/null || { echo 'taskset is required for this shared-host build.'; exit 1; }
taskset -c "$BUILD_CPUS" true || { echo 'Check ACOFFEE_BUILD_CPUS against taskset -pc $$.'; exit 1; }

# Inherit these limits in child processes as well as the main Node process.
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--v8-pool-size=2"
export RAYON_NUM_THREADS=2
export UV_THREADPOOL_SIZE=2

taskset -c "$BUILD_CPUS" node node_modules/next/dist/bin/next build --webpack
test -s .next/BUILD_ID
