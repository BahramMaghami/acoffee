import nextEnv from '@next/env'
nextEnv.loadEnvConfig(process.cwd())
const { getDb } = await import('../lib/db')
const { dispatchAdminPaidSms } = await import('../lib/admin-paid-sms')
const db = getDb()
try {
  const orderId = process.argv.find(arg => arg.startsWith('--order='))?.slice(8)
  const jobs = await db.adminPaidSms.findMany({ where: orderId ? { orderId } : { status: 'PENDING' }, select: { orderId: true, status: true, messageId: true, errorCode: true, createdAt: true }, orderBy: { createdAt: 'asc' }, take: 100 })
  // Read-only by default. Explicit --send sends only never-claimed PENDING jobs.
  for (const job of jobs) {
    if (process.argv.includes('--send')) console.log(JSON.stringify({ orderId: job.orderId, result: await dispatchAdminPaidSms(job.orderId, db) }))
    else console.log(JSON.stringify(job))
  }
} finally { await db.$disconnect() }
