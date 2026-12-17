/* eslint-disable @typescript-eslint/no-require-imports -- cPanel CommonJS startup file */
// nphost7: keep the original Passenger process and constrain it before loading Next.
const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { availableParallelism } = require('node:os')

function sample(stage) {
  const status = readFileSync('/proc/self/status', 'utf8')
  const threads = Number(status.match(/^Threads:\s+(\d+)/m)?.[1])
  const rssMiB = Math.round(process.memoryUsage().rss / 1048576)
  console.log('[runtime]', { stage, pid: process.pid, threads, rssMiB, cpus: availableParallelism() })
}

sample('node')
execFileSync('/bin/taskset', ['-apc', '0,1', String(process.pid)], {
  stdio: 'ignore', timeout: 3000,
})
if (availableParallelism() > 2) throw new Error('CPU affinity was not applied')
process.env.RAYON_NUM_THREADS = '2'
process.env.VIPS_CONCURRENCY = '1'
sample('limited')

if (require.main === module && process.argv[2] === '--probe') {
  probe().catch(() => {
    console.error('Runtime probe failed')
    process.exitCode = 1
  })
} else {
  require('./server.cjs')
  setTimeout(() => sample('after-start'), 10000).unref()
}

async function probe() {
  const { parse } = require('dotenv')
  const test = parse(readFileSync('.env.pg13-test'))
  const url = new URL(test.DATABASE_URL)
  if (url.hostname !== '127.0.0.1' || url.pathname !== '/zpbanyft_acoffee_test' ||
      url.port !== '5432' || url.search !== '?sslmode=disable') throw new Error('Invalid test database')
  Object.assign(process.env, {
    DATABASE_URL: url.href, DIRECT_URL: url.href, ADMIN_PAID_SMS_ENABLED: 'false',
    KAVENEGAR_API_KEY: '', SMTP_HOST: '', ZARINPAL_MERCHANT_ID: '', ZARINPAL_SANDBOX: 'true',
  })
  const { randomBytes } = require('node:crypto')
  const token = randomBytes(32).toString('hex')
  const app = require('next')({ dev: false, dir: __dirname })
  await app.prepare()
  sample('ready')
  const handle = app.getRequestHandler()
  const server = require('node:http').createServer((req, res) => {
    if (req.headers['x-probe'] !== token || req.method !== 'GET' ||
        !['/login', '/'].includes(req.url)) return res.writeHead(403).end()
    return handle(req, res).catch(() => res.destroy())
  })
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    for (const route of ['/login', '/', '/']) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + route, {
        headers: { 'x-probe': token }, redirect: 'error', signal: AbortSignal.timeout(6000),
      })
      const html = await response.text()
      sample(route + ' ' + response.status)
      if (!response.ok || (route === '/' && !html.includes('category-slider')))
        throw new Error('Unexpected page')
    }
  } finally {
    server.close()
    await app.close()
  }
}
