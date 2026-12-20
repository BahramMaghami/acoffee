import 'server-only'
import { createPublicKey, type KeyObject } from 'node:crypto'
import { errors, jwtVerify } from 'jose'
import type { CatalogRow } from './catalog'
import { shopOrigin, torobQuery, torobResponse } from './torob-products'

// https://github.com/torob/Torob-Sync/blob/main/torob_api_token_guide.md
const torobKey = createPublicKey(`-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`)
const audience = new URL(shopOrigin).host

async function authFailure(headers: Headers, key: KeyObject) {
  const token = headers.get('X-Torob-Token')
  if (!token) return 'missing_token'
  const host = headers.get('host')?.toLowerCase()
  if (host !== audience && host !== audience + ':443') return 'unexpected_host'

  // The token guide uses X-, while the Persian V3 curl example uses C-.
  // https://panel.torob.com/s/torobApiV3
  const version = headers.get('X-Torob-Token-Version')
  const alternate = headers.get('C-Torob-Token-Version')
  if ([version, alternate].some(v => v !== null && v !== '1'))
    return 'unsupported_version'

  try {
    const { payload, protectedHeader } = await jwtVerify(token, key, {
      algorithms: ['EdDSA'],
      audience,
      requiredClaims: ['exp', 'nbf', 'aud'],
    })
    if (payload.aud !== audience) return 'audience_mismatch'
    // Only trust the JWT version after the signature check.
    const v = protectedHeader.v
    if (v !== undefined && v !== 1 && v !== '1') return 'unsupported_signed_version'
    if (!version && !alternate && v === undefined) return 'missing_version'
    return null
  } catch (error) {
    if (error instanceof errors.JWTExpired) return 'expired'
    if (error instanceof errors.JWTClaimValidationFailed) {
      if (error.reason === 'missing') {
        if (error.claim === 'nbf') return 'missing_nbf'
        if (error.claim === 'exp') return 'missing_exp'
        return 'missing_aud'
      }
      if (error.claim === 'aud') return 'audience_mismatch'
      if (error.claim === 'nbf') return 'invalid_not_before'
      return 'invalid_claim'
    }
    if (error instanceof errors.JWSSignatureVerificationFailed) return 'invalid_signature'
    if (error instanceof errors.JOSEAlgNotAllowed) return 'invalid_algorithm'
    if (error instanceof errors.JOSEError) return 'invalid_token'
    return 'verification_error'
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
    const failure = await authFailure(request.headers, key)
    if (failure) {
      // Never log headers, JWTs or jose exceptions (they can contain the payload).
      console.warn('[torob:auth]', new Date().toISOString(), failure)
      return json({ error: 'Unauthorized' }, 401)
    }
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
