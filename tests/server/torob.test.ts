import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import { SignJWT } from 'jose'
import { Prisma } from '../../generated/prisma/client'
import type { CatalogRow } from '../../lib/catalog'
import { createTorobHandler } from '../../lib/torob'
import { shopOrigin, torobQuery, torobResponse } from '../../lib/torob-products'
import { POST } from '../../app/torob_api/v3/products/route'

const list = { page: 1, sort: 'date_added_desc' } as const
function coffee(slug = 'coffee', weights = [250, 500], grades = ['standard', 'vip'], roasts = ['medium', 'medium-dark']): CatalogRow {
  const createdAt = new Date('2026-12-01T10:00:00Z')
  const updatedAt = new Date('2026-12-05T10:00:00Z')
  return {
    id: 'group-' + slug, slug, name: '۱۰۰٪ روبوستا', description: '', origin: '', cafeGroup: null,
    isActive: true, imageUrl: null, imagePublicId: null, weights, grades, roasts, createdAt, updatedAt,
    sortOrder: 0, basePrices: {}, categoryId: 'c',
    category: { id: 'c', slug: 'blend', name: 'ترکیبی', wholesale: false, sortOrder: 1,
      defaultWeights: weights, defaultGrades: grades, defaultRoasts: roasts },
    variants: weights.flatMap(weightGrams => grades.flatMap(grade =>
      (roasts.length ? roasts : ['default']).map(roast => {
        const id = [slug, weightGrams, roast, grade].join('-')
        return { id, slug: id, name: id, catalogProductId: 'group-' + slug, description: '', weightGrams, grade, roast,
          isActive: true, price: new Prisma.Decimal(weightGrams * 1000), originalPrice: null, discountPercent: 0,
          manualPrice: false, grindOptions: ['WHOLE_BEAN' as const], imageUrl: null, createdAt, updatedAt }
      }))),
  }
}

test('weight and grade stay distinct, equal roasts merge and each link selects its offer', () => {
  const row = coffee()
  const { products } = torobResponse(list, [row])
  assert.equal(products.length, 4)
  assert.equal(new Set(products.map(p => p.page_unique)).size, 4)
  for (const p of products) {
    assert.equal(p.product_group_id, row.id)
    assert.deepEqual(p.image_links, [shopOrigin + '/images/acoffee.jpg'])
    assert.equal(p.spec['درجه رست'], 'مدیوم / مدیوم-دارک')
    assert.deepEqual(torobResponse({ page_urls: [p.page_url] }, [row]).products, [p])
    assert.deepEqual(torobResponse({ page_uniques: [p.page_unique] }, [row]).products, [p])
  }
  const link = shopOrigin + '/shop/coffee?roast=medium-dark&grade=vip&weight=500&utm_source=torob'
  const [offer] = torobResponse({ page_urls: [link] }, [row]).products
  assert.match(offer.title, /Premium Blend/)
  assert.equal(offer.current_price, 500000)
  assert.equal(torobResponse({ page_urls: [shopOrigin + '/shop/coffee'] }, [row]).products.length, 1)
  assert.equal(torobResponse({ page_urls: [link.replace(shopOrigin, 'https://other.example')] }, [row]).total, 0)
  row.roasts.reverse()
  assert.deepEqual(torobResponse(list, [row]).products, products)
})

test('different prices or availability split roasts, including wholesale and discounts', () => {
  const row = coffee('bulk', [5000, 10000])
  row.category.wholesale = true
  row.category.name = 'کافه و شرکت‌ها'
  row.imageUrl = 'https://res.cloudinary.com/shop/image/upload/photo.jpg'
  row.variants[1].price = new Prisma.Decimal(4800000)
  row.variants[1].originalPrice = new Prisma.Decimal(5000000)
  row.variants[3].isActive = false
  const { products } = torobResponse(list, [row])
  assert.equal(products.length, 6)
  const discount = products.find(p => p.old_price)!
  assert.equal(discount.current_price, 4800000)
  assert.equal(discount.old_price, 5000000)
  assert.equal(discount.category_name, row.category.name)
  assert.equal(discount.image_links[0], row.imageUrl)
  assert.match(discount.title, /مدیوم-دارک/)
  assert.match(discount.page_url, /roast=medium-dark/)
  assert.equal(products.filter(p => !p.availability && p.current_price === 0).length, 1)
  assert.equal(products.filter(p => p.page_url.includes('weight=10000')).length, 2)
})

test('no roast, unknown price, removed and hidden products', () => {
  const row = coffee('traditional', [250], ['standard'], [])
  row.variants[0].price = null
  const [p] = torobResponse(list, [row]).products
  assert.equal(p.availability, false)
  assert.equal(p.current_price, 0)
  assert.equal(p.page_url.includes('roast='), false)
  assert.equal(p.spec['درجه رست'], undefined)
  row.isActive = false
  assert.equal(torobResponse({ page_uniques: [p.page_unique] }, [row]).total, 0)
  assert.deepEqual(torobResponse({ page_urls: [p.page_url] }, []).products, [])
})

test('both pagination modes are deterministic across 100-item boundaries', () => {
  const rows = Array.from({ length: 26 }, (_, i) => coffee('test-' + i))
  rows[0].updatedAt = new Date('2026-12-10T00:00:00Z')
  const page = torobResponse({ page: 1, sort: 'date_updated_desc' }, rows)
  assert.equal(page.products[0].product_group_id, rows[0].id)
  assert.equal(page.total, 104)
  assert.equal(page.max_pages, 2)
  assert.equal(page.products.length, 100)
  assert.equal(torobResponse({ ...list, page: 2 }, rows).products.length, 4)
  const first = torobResponse({ sort: 'product_id_desc' }, rows)
  assert.ok(first.next_cursor)
  const last = torobResponse({ sort: 'product_id_desc', cursor: first.next_cursor }, rows.reverse())
  assert.equal(last.next_cursor, null)
  assert.equal(first.products.length, 100)
  assert.equal(last.products.length, 4)
  assert.equal(new Set([...first.products, ...last.products].map(p => p.page_unique)).size, 104)
  for (const input of [{}, { page: 1 }, { ...list, page: 0 }, { ...list, cursor: 'a' }, { page_urls: [] },
    { page_uniques: [''] }, { sort: 'product_id_desc', page: 1 }, { sort: 'product_id_desc', limit: 1 }])
    assert.equal(torobQuery.safeParse(input).success, false)
})

test('Torob V3 accepts both documented headers and a verified JWT version, without leaking secrets', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const host = new URL(shopOrigin).host
  const now = Math.floor(Date.now() / 1000)
  const sign = (v?: string | number, aud = host) =>
    new SignJWT({ aud, exp: now + 60, nbf: now - 60 })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', v }).sign(privateKey)
  const standard = { 'X-Torob-Token-Version': '1' }
  const alternate = { 'C-Torob-Token-Version': '1' }
  let reads = 0
  const handle = createTorobHandler(async () => { reads++; return [coffee()] }, publicKey)
  const send = (token: string, headers: Record<string, string> = {}) =>
    handle(new Request(shopOrigin + '/torob_api/v3/products', {
      method: 'POST', body: JSON.stringify(list),
      headers: { host, 'Content-Type': 'application/json', 'X-Torob-Token': token, ...headers },
    }))
  const jwt = await sign()
  assert.equal((await send(jwt, standard)).status, 200)
  assert.equal((await send(jwt, alternate)).status, 200)
  assert.equal((await send(await sign(1))).status, 200)
  assert.equal((await send(await sign('1'), { host: host + ':443' })).status, 200)
  assert.equal((await send(jwt)).status, 401)
  assert.equal((await send(jwt, { ...alternate, 'X-Torob-Token-Version': '2' })).status, 401)
  assert.equal((await send(await sign(2), alternate)).status, 401)
  assert.equal((await send('invalid', alternate)).status, 401)
  const other = await sign(1, 'other.example')
  const response = await send(other, alternate)
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Unauthorized' })
  assert.equal(reads, 4)
  const logs = JSON.stringify(warn.mock.calls.map(call => call.arguments))
  assert.match(logs, /audience_mismatch/)
  assert.ok(!logs.includes(jwt) && !logs.includes(other) && !logs.includes('other.example'))
})

test('only signed, current Torob requests for our host reach the catalog', async () => {
  const keys = generateKeyPairSync('ed25519')
  const host = new URL(shopOrigin).host
  const now = Math.floor(Date.now() / 1000)
  const sign = (claims = {}) => new SignJWT({ aud: host, nbf: now - 60, exp: now + 60, ...claims })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', v: 1 }).sign(keys.privateKey)
  const token = await sign()
  const req = (jwt = token, body = JSON.stringify(list), domain = host, version = '1') =>
    new Request(shopOrigin + '/torob_api/v3/products', { method: 'POST', body, headers: {
      host: domain, 'Content-Type': 'application/json', 'X-Torob-Token': jwt, 'X-Torob-Token-Version': version,
    } })
  let reads = 0
  const handle = createTorobHandler(async () => { reads++; return [coffee()] }, keys.publicKey)
  assert.equal((await POST(req())).status, 401)
  for (const request of [req(''), req('invalid'), req(await sign({ aud: 'other.example' })), req(await sign({ exp: now - 1 })),
    req(await sign({ nbf: now + 30 })), req(await sign({ exp: undefined })), req(await sign({ nbf: undefined })),
    req(token, '{}', 'other.example'), req(token, '{}', host, '2')])
    assert.equal((await handle(request)).status, 401)
  assert.equal((await handle(req(token, '{'))).status, 400)
  assert.equal((await handle(req(token, '{}'))).status, 400)
  assert.equal(reads, 0)
  const result = await handle(req())
  assert.equal(result.status, 200)
  assert.equal((await result.json()).total, 4)
  assert.equal(reads, 1)
  const offline = createTorobHandler(async () => { throw new Error('offline') }, keys.publicKey)
  assert.equal((await offline(req())).status, 503)
})
