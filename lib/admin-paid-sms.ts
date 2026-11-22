import 'server-only'
import Kavenegar from 'kavenegar'
import type { Prisma, Order } from '@/generated/prisma/client'
import { getDb } from './db'

export const adminPaidSmsRecipient = '09115905681'
export function adminPaidSmsConfig() {
  const apiKey = process.env.KAVENEGAR_API_KEY?.trim()
  const template = process.env.KAVENEGAR_ADMIN_PAID_TEMPLATE?.trim()
  return process.env.ADMIN_PAID_SMS_ENABLED === 'true' && apiKey && template
    ? { apiKey, template }
    : null
}

// Called inside the payment transaction. No historical backfill, no sandbox SMS.
export async function queueAdminPaidSms(
  tx: Prisma.TransactionClient,
  order: Pick<Order, 'id' | 'paymentEnvironment'>,
) {
  if (order.paymentEnvironment !== 'LIVE') return
  await tx.adminPaidSms.upsert({
    where: { orderId: order.id },
    update: {},
    create: { orderId: order.id, recipient: adminPaidSmsRecipient },
  })
}

export class AdminSmsError extends Error {
  constructor(public readonly code: 'TIMEOUT' | 'REJECTED' | 'UNKNOWN') {
    super(code)
  }
}
export async function sendAdminPaidSms(
  number: number,
  config: NonNullable<ReturnType<typeof adminPaidSmsConfig>>,
) {
  if (!Number.isSafeInteger(number) || number < 1)
    throw new AdminSmsError('REJECTED')
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new AdminSmsError('TIMEOUT')), 8000)
    try {
      Kavenegar.KavenegarApi({ apikey: config.apiKey }).VerifyLookup(
        {
          receptor: adminPaidSmsRecipient,
          token: String(number),
          template: config.template,
          type: 'sms',
        },
        (entries, status) => {
          clearTimeout(timer)
          if (status !== 200) {
            reject(
              new AdminSmsError(
                typeof status === 'number' && status >= 400 && status < 500
                  ? 'REJECTED'
                  : 'UNKNOWN',
              ),
            )
            return
          }
          const entry = Array.isArray(entries) ? entries[0] : entries
          const id =
            entry && typeof entry === 'object' && 'messageid' in entry
              ? entry.messageid
              : null
          if (
            (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) ||
            (typeof id === 'string' && /^\d+$/.test(id))
          )
            resolve(String(id))
          else reject(new AdminSmsError('UNKNOWN'))
        },
      )
    } catch {
      clearTimeout(timer)
      reject(new AdminSmsError('UNKNOWN'))
    }
  })
}

// Claim before contacting the provider; never repeat an ambiguous send. ACCEPTED
// means the provider accepted the request, not a handset delivery receipt.
export async function dispatchAdminPaidSms(
  orderId: string,
  db = getDb(),
  send = sendAdminPaidSms,
) {
  const config = adminPaidSmsConfig()
  if (!config) return 'DISABLED'
  const job = await db.adminPaidSms.findUnique({
    where: { orderId },
    include: {
      order: {
        select: { number: true, paymentStatus: true, paymentEnvironment: true },
      },
    },
  })
  if (
    !job ||
    job.status !== 'PENDING' ||
    job.recipient !== adminPaidSmsRecipient ||
    job.order.paymentStatus !== 'PAID' ||
    job.order.paymentEnvironment !== 'LIVE'
  )
    return 'SKIPPED'
  const claim = await db.adminPaidSms.updateMany({
    where: {
      orderId,
      status: 'PENDING',
      order: { paymentStatus: 'PAID', paymentEnvironment: 'LIVE' },
    },
    data: {
      status: 'SENDING',
      startedAt: new Date(),
      template: config.template,
    },
  })
  if (claim.count !== 1) return 'SKIPPED'
  try {
    const messageId = await send(job.order.number, config)
    await db.adminPaidSms.update({
      where: { orderId },
      data: {
        status: 'ACCEPTED',
        messageId,
        acceptedAt: new Date(),
        errorCode: null,
      },
    })
    return 'ACCEPTED'
  } catch (error) {
    const code = error instanceof AdminSmsError ? error.code : 'UNKNOWN'
    await db.adminPaidSms.update({
      where: { orderId },
      data: {
        status: code === 'REJECTED' ? 'REJECTED' : 'UNKNOWN',
        errorCode: code,
      },
    })
    console.error('[admin-paid-sms]', { orderId, code })
    return code
  }
}
