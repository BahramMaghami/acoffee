import 'server-only'
import { createPublicKey, type KeyObject } from 'node:crypto'
import { jwtVerify } from 'jose'
import type { CatalogRow } from './catalog'
import { shopOrigin, torobQuery, torobResponse } from './torob-products'

// https://github.com/torob/Torob-Sync/blob/main/torob_api_token_guide.md
const torobKey = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`)
const audience = new URL(shopOrigin).host

async function authorized(headers: Headers, key: KeyObject) {
  const token = headers.get('X-Torob-Token')
  if (
    !token ||
    headers.get('X-Torob-Token-Version') !== '1' ||
    headers.get('host')?.toLowerCase() !== audience
  )
    return false
  try {
    const { payload, protectedHeader } = await jwtVerify(token, key, {
      algorithms: ['EdDSA'],
      audience,
      requiredClaims: ['exp', 'nbf', 'aud'],
    })
    return (
      payload.aud === audience &&
      (protectedHeader.v === undefined || protectedHeader.v === 1)
    )
  } catch {
    return false
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export function createTorobHandler(
  loadCatalog: () => Promise<CatalogRow[]>,
  key = torobKey,
) {
  return async function POST(request: Request) {
    if (!(await authorized(request.headers, key)))
      return json({ error: 'Unauthorized' }, 401)
    if (
      request.headers
        .get('content-type')
        ?.split(';')[0]
        .trim()
        .toLowerCase() !== 'application/json'
    )
      return json({ error: 'Expected application/json' }, 400)
    const parsed = torobQuery.safeParse(await request.json().catch(() => null))
    if (!parsed.success)
      return json({ error: 'Invalid Torob product query' }, 400)
    try {
      return json(torobResponse(parsed.data, await loadCatalog()))
    } catch {
      // An empty catalog would tell Torob to remove legitimate listings.
      console.error('[torob] Could not load the product feed')
      return json({ error: 'Catalog temporarily unavailable' }, 503)
    }
  }
}
