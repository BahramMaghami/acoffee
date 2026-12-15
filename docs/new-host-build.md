# Build on the new cPanel host

Verified host: `nphost7`, account `zpbanyft`, Node.js `22.18.0`.
Application root: `/home/zpbanyft/repositories/acoffee`.

After activating the Node environment using the command supplied by cPanel,
install dependencies and generate Prisma Client as previously configured, then run:

```bash
bash scripts/build-cpanel.sh
```

The helper performs only the Next.js build. It does not restore databases,
apply migrations, seed data, restart the application or switch DNS.

The successful manual build used `experimental.cpus: 1`, CPU affinity `0,1`,
V8 pool size 2, `RAYON_NUM_THREADS=2` and `UV_THREADPOOL_SIZE=2`.
The script preserves those settings. On a different host, inspect
`taskset -pc $$` and set `ACOFFEE_BUILD_CPUS` to permitted CPU IDs.

The older `.cpanel.yml`, deployment/restart scripts and GitHub workflow still
target the old host. Do not use them for this migration until their paths,
Node environment, SSH destination and HTTPS health-check IP are updated and
verified. The new database is not yet restored and DNS cutover is pending.

Before pulling this change on the new host, preserve the manually edited
`next.config.ts` outside the repository and inspect `git diff`. Reconcile that
edit with the committed configuration rather than discarding other host changes.
