import { test } from 'node:test'
import assert from 'node:assert/strict'
import Kavenegar from 'kavenegar'
import { adminPaidSmsConfig, adminPaidSmsRecipient, AdminSmsError, dispatchAdminPaidSms, queueAdminPaidSms, sendAdminPaidSms } from '../../lib/admin-paid-sms'
import { paymentFixture, sandboxConfig, owner } from '../helpers/payment-fixture'
import { paymentService } from '../../lib/payments'

test('admin paid notification claims once, skips sandbox/unpaid and keeps uncertain sends from retrying', async () => {
  const keys = ['ADMIN_PAID_SMS_ENABLED', 'KAVENEGAR_API_KEY', 'KAVENEGAR_ADMIN_PAID_TEMPLATE'] as const
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  Object.assign(process.env, { ADMIN_PAID_SMS_ENABLED: 'true', KAVENEGAR_API_KEY: 'test-key', KAVENEGAR_ADMIN_PAID_TEMPLATE: 'acoffeeorderpaid' })
  let status = 'PENDING', calls = 0, claimed = false
  const order = { number: 123, paymentStatus: 'PAID', paymentEnvironment: 'LIVE' }
  const db = { adminPaidSms: {
    findUnique: async () => ({ status, recipient: adminPaidSmsRecipient, order }),
    updateMany: async () => { if (claimed) return { count: 0 }; claimed = true; status = 'SENDING'; return { count: 1 } },
    update: async ({ data }: { data: { status: string } }) => { status = data.status },
  } } as unknown as Parameters<typeof dispatchAdminPaidSms>[1]
  const send = async (number: number) => { calls++; assert.equal(number, 123); return '987654' }
  try {
    order.paymentStatus = 'UNPAID'; assert.equal(await dispatchAdminPaidSms('id', db, send), 'SKIPPED')
    order.paymentStatus = 'PAID'; order.paymentEnvironment = 'SANDBOX'; assert.equal(await dispatchAdminPaidSms('id', db, send), 'SKIPPED')
    order.paymentEnvironment = 'LIVE'
    const results = await Promise.all([dispatchAdminPaidSms('id', db, send), dispatchAdminPaidSms('id', db, send)])
    assert.equal(results.filter(result => result === 'ACCEPTED').length, 1)
    assert.equal(calls, 1); assert.equal(status, 'ACCEPTED')
    assert.equal(await dispatchAdminPaidSms('id', db, send), 'SKIPPED')
    status = 'PENDING'; claimed = false
    assert.equal(await dispatchAdminPaidSms('id', db, async () => { throw new AdminSmsError('TIMEOUT') }), 'TIMEOUT')
    assert.equal(status, 'UNKNOWN')
    assert.equal(await dispatchAdminPaidSms('id', db, send), 'SKIPPED')
    status = 'PENDING'; claimed = false
    assert.equal(await dispatchAdminPaidSms('id', db, async () => { throw new AdminSmsError('REJECTED') }), 'REJECTED')
    assert.equal(status, 'REJECTED')
    assert.equal(await dispatchAdminPaidSms('id', db, send), 'SKIPPED')
    status = 'PENDING'; claimed = false
    delete process.env.KAVENEGAR_ADMIN_PAID_TEMPLATE
    assert.equal(await dispatchAdminPaidSms('id', db, send), 'DISABLED')
    assert.equal(claimed, false)
  } finally { for (const key of keys) { if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key] } }
})

test('settlement queue only adds live orders and does not reset an existing notification', async () => {
  const calls: unknown[] = []
  const tx = { adminPaidSms: { upsert: async (input: unknown) => { calls.push(input) } } } as unknown as Parameters<typeof queueAdminPaidSms>[0]
  await queueAdminPaidSms(tx, { id: 'sandbox', paymentEnvironment: 'SANDBOX' })
  await queueAdminPaidSms(tx, { id: 'legacy', paymentEnvironment: null })
  assert.equal(calls.length, 0)
  await queueAdminPaidSms(tx, { id: 'live', paymentEnvironment: 'LIVE' })
  assert.deepEqual(calls, [{ where: { orderId: 'live' }, update: {}, create: { orderId: 'live', recipient: '09115905681' } }])
})

test('official SDK sends only to the fixed admin with the order number and no OTP secret', async t => {
  let status: number | undefined = 200
  t.mock.method(Kavenegar, 'KavenegarApi', () => ({ VerifyLookup: (input: unknown, callback: (entries: unknown, status?: number) => void) => {
    assert.deepEqual(input, { receptor: '09115905681', token: '123', template: 'acoffeeorderpaid', type: 'sms' })
    callback([{ messageid: 456 }], status)
  } }))
  const config = { apiKey: 'fake-test-key', template: 'acoffeeorderpaid' }
  assert.equal(await sendAdminPaidSms(123, config), '456')
  status = 403; await assert.rejects(sendAdminPaidSms(123, config), { code: 'REJECTED' })
  status = undefined; await assert.rejects(sendAdminPaidSms(123, config), { code: 'UNKNOWN' })
  assert.ok(adminPaidSmsConfig() === null || typeof adminPaidSmsConfig()?.template === 'string')
})

test('real payment service queues one live notification only after successful verification', async () => {
  const enabled = process.env.ADMIN_PAID_SMS_ENABLED
  process.env.ADMIN_PAID_SMS_ENABLED = 'false'
  try {
    const f = paymentFixture()
    f.state.order.paymentEnvironment = 'LIVE'
    const service = paymentService(f.db, { ...sandboxConfig, environment: 'LIVE' }, f.gateway, () => new Date('2026-11-08T10:00:00Z'))
    await service.begin('order', owner)
    assert.equal(f.state.smsJobs.length, 0)
    f.state.failSettlement = true
    await service.check('order', owner, f.state.payments[0].authority!, 'OK')
    assert.equal(f.state.smsJobs.length, 0)
    assert.notEqual(f.state.order.paymentStatus, 'PAID')
    f.state.failSettlement = false
    await service.check('order', owner, f.state.payments[0].authority!, 'OK')
    assert.equal(f.state.order.paymentStatus, 'PAID')
    assert.deepEqual(f.state.smsJobs, [{ orderId: 'order', recipient: '09115905681' }])
    await service.check('order', owner)
    assert.equal(f.state.smsJobs.length, 1)
  } finally { if (enabled === undefined) delete process.env.ADMIN_PAID_SMS_ENABLED; else process.env.ADMIN_PAID_SMS_ENABLED = enabled }
})
