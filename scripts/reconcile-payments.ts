import nextEnv from '@next/env'
import { readFileSync } from 'node:fs'
const started = performance.now()
const cron = process.argv.includes('--cpanel')
const dryRun = process.argv.includes('--dry-run')
const live = process.argv.includes('--live')
if (live && dryRun) throw new Error('Choose one mode')
const inBudget = () => !cron || performance.now() - started < 60_000
nextEnv.loadEnvConfig(process.cwd())
const { getDb } = await import('../lib/db')
const { paymentService } = await import('../lib/payments')
const { paymentConfig, activePaymentStates } = await import('../lib/payment-rules')
const config = paymentConfig()
if (config.environment === 'LIVE' && !live && !dryRun) throw new Error('Live reconciliation requires explicit --live; no changes made.')
if (cron) {
  const url = new URL(process.env.DATABASE_URL!)
  if ((!live && !dryRun) || config.environment !== 'LIVE' || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/zpbanyft_acoffee_live' || url.port !== '5432' || url.search !== '?sslmode=disable')
    throw new Error('Unexpected cPanel database or payment environment')
}
const db = getDb()
try {
  const { dispatchAdminPaidSms, adminPaidSmsConfig } = await import('../lib/admin-paid-sms')
  const smsEnabled = config.environment === 'LIVE' && Boolean(adminPaidSmsConfig())
  const where: import('../generated/prisma/client').Prisma.OrderWhereInput = { paymentEnvironment: config.environment, paymentStatus: { not: 'PAID' }, OR: [
    { payments: { some: { status: { in: [...activePaymentStates] } } } },
    { paymentExpiresAt: { lte: new Date() }, discountReservation: { status: 'ACTIVE' }, payments: { none: {} } },
  ] }
  const pending = { status: 'PENDING', order: { paymentStatus: 'PAID', paymentEnvironment: 'LIVE' } } as const
  const summary = await db.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    const orders = await tx.order.findMany({ where, select: { id: true }, orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: cron ? 5 : 100 })
    const pendingSms = config.environment === 'LIVE' ? await tx.adminPaidSms.count({ where: pending }) : 0
    return { orders, pendingSms }
  })
  const { orders, pendingSms } = summary
  console.log(JSON.stringify({ environment: config.environment, dryRun, selected: orders.length, pendingSms, smsEnabled }))
  if (!dryRun) {
  const service = paymentService(db, config)
  const check = cron ? service.checkAndQueueOnly : service.check
  const counts: Record<string, number> = {}
  let checked = 0
  for (const order of orders) {
    if (!inBudget()) break
    checked++
    try { const outcome = await check(order.id); counts[outcome.status] = (counts[outcome.status] ?? 0) + 1 }
    catch { counts.ERROR = (counts.ERROR ?? 0) + 1; process.exitCode = 1 }
  }
  console.log(JSON.stringify({ environment: config.environment, checked, results: counts }))
    if (smsEnabled && inBudget()) {
      const jobs = await db.adminPaidSms.findMany({ where: pending, select: { orderId: true }, orderBy: { createdAt: 'asc' }, take: cron ? 3 : 20 })
      for (const job of jobs) {
        if (!inBudget()) break
        try { await dispatchAdminPaidSms(job.orderId, db) }
        catch { console.error('[admin-paid-sms] Queue dispatch unavailable', { orderId: job.orderId }); process.exitCode = 1 }
      }
    }
  }
  if (cron) console.log(JSON.stringify({ elapsedMs: Math.round(performance.now()-started),
    threads: Number(readFileSync('/proc/self/status','utf8').match(/^Threads:\s+(\d+)/m)?.[1]),
    peakRssKiB: process.resourceUsage().maxRSS }))
} catch {
  console.error('Reconciliation failed. Check database connectivity and schema.')
  process.exitCode = 1
} finally { await db.$disconnect() }
