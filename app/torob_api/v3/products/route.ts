import { getDb } from '@/lib/db'
import { createTorobHandler } from '@/lib/torob'

export const runtime = 'nodejs'

export const POST = createTorobHandler(() =>
  getDb().catalogProduct.findMany({
    where: { isActive: true },
    include: { category: true, variants: true },
  }),
)
