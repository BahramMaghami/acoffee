import 'server-only'
import { z } from 'zod'
import { storefrontProduct, type CatalogRow } from './catalog'
import {
  formatWeight,
  gradeLabels,
  productVariants,
  roastOptions,
  storefrontImages,
  type StoreVariant,
} from './storefront'

export const shopOrigin = 'https://acoffeeroasters.com'
const pageSize = 100
const id = z.string().min(1).max(200)
const pageUrl = z.url({ protocol: /^https$/ }).max(1500)
export const torobQuery = z.union([
  z.strictObject({ page_urls: z.array(pageUrl).min(1) }),
  z.strictObject({ page_uniques: z.array(id).min(1) }),
  z.strictObject({
    page: z.int().positive(),
    sort: z.enum(['date_added_desc', 'date_updated_desc']),
  }),
  z.strictObject({ sort: z.literal('product_id_desc'), cursor: id.optional() }),
])
type Query = z.infer<typeof torobQuery>

function productUrl(v: StoreVariant) {
  const url = new URL('/shop/' + encodeURIComponent(v.product.slug), shopOrigin)
  url.searchParams.set('weight', String(v.weightGrams))
  url.searchParams.set('grade', v.grade)
  if (v.roast) url.searchParams.set('roast', v.roast)
  return url.href
}

function available(v: StoreVariant) {
  return v.isActive && v.price !== null && v.price > 0
}

function offers(row: CatalogRow) {
  if (!row.isActive) return []
  const product = storefrontProduct(row)
  const sources = new Map(row.variants.map((sku) => [sku.slug, sku]))
  const groups = new Map<string, StoreVariant[]>()
  for (const variant of productVariants(product)) {
    const key = variant.weightGrams + '-' + variant.grade
    const group = groups.get(key) ?? []
    group.push(variant)
    groups.set(key, group)
  }

  return [...groups.values()].flatMap((group) => {
    // Keep the representative SKU stable when the admin reorders roasts.
    group.sort((a, b) => (a.roast ?? '').localeCompare(b.roast ?? '', 'en'))
    const first = group[0]
    const merge = group.every(
      (v) => v.price === first.price && available(v) === available(first),
    )
    const updated = Math.max(
      row.updatedAt.getTime(),
      ...group.map((v) => sources.get(v.id)!.updatedAt.getTime()),
    )
    return (merge ? [group] : group.map((v) => [v])).map((choices) => {
      const v = choices[0]
      const weight = formatWeight(v.weightGrams)
      const grade =
        product.grades.length > 1 || v.grade === 'vip'
          ? gradeLabels[v.grade]
          : undefined
      const roasts = choices.flatMap((c) =>
        roastOptions.filter((r) => r.value === c.roast).map((r) => r.label),
      )
      const spec: Record<string, string> = { وزن: weight }
      if (grade) spec['نوع قهوه'] = grade
      if (roasts.length) spec['درجه رست'] = roasts.join(' / ')
      const inStock = available(v)
      const item = {
        page_unique: v.id,
        product_group_id: row.id,
        page_url: productUrl(v),
        title: [product.name, weight, grade, !merge && roasts[0]]
          .filter(Boolean)
          .join(' · '),
        current_price: inStock ? v.price! : 0,
        ...(inStock && v.originalPrice !== null && v.originalPrice > v.price!
          ? { old_price: v.originalPrice }
          : {}),
        availability: inStock,
        category_name: product.categoryLabel,
        image_links: [
          new URL(product.imageUrl || storefrontImages.light, shopOrigin).href,
        ],
        spec,
        date_added: sources.get(v.id)!.createdAt.toISOString(),
        date_updated: new Date(updated).toISOString(),
      }
      return { item, choices }
    })
  })
}

// A bare storefront URL opens the default selection. Ignore tracking parameters.
function matches(url: URL, v: StoreVariant) {
  if (
    url.origin !== shopOrigin ||
    url.pathname.replace(/\/$/, '') !==
      '/shop/' + encodeURIComponent(v.product.slug)
  )
    return false
  const p = url.searchParams
  const defaultWeight = v.product.weights.includes(250)
    ? 250
    : v.product.weights[0]
  return (
    (p.get('weight') ?? String(defaultWeight)) === String(v.weightGrams) &&
    (p.get('grade') ?? v.product.grades[0]) === v.grade &&
    (p.get('roast') ?? v.product.roasts[0]) === v.roast
  )
}

export function torobResponse(query: Query, catalog: CatalogRow[]) {
  const all = catalog.flatMap(offers)
  const api_version = 'torob_api_v3'
  if ('page_urls' in query || 'page_uniques' in query) {
    const urls =
      'page_urls' in query ? query.page_urls.map((url) => new URL(url)) : []
    const ids = new Set('page_uniques' in query ? query.page_uniques : [])
    const products = all
      .filter(
        ({ item, choices }) =>
          ids.has(item.page_unique) ||
          choices.some((v) => urls.some((url) => matches(url, v))),
      )
      .map(({ item }) => item)
    return {
      api_version,
      current_page: 1,
      total: products.length,
      max_pages: 1,
      next_cursor: null,
      products,
    }
  }

  const items = all.map(({ item }) => item)
  const byId = (a: (typeof items)[number], b: (typeof items)[number]) =>
    a.page_unique < b.page_unique ? 1 : a.page_unique > b.page_unique ? -1 : 0
  if (query.sort === 'product_id_desc') {
    const after = items
      .filter((item) => !query.cursor || item.page_unique < query.cursor)
      .sort(byId)
    const products = after.slice(0, pageSize)
    return {
      api_version,
      current_page: null,
      total: null,
      max_pages: null,
      products,
      next_cursor:
        after.length > pageSize ? products[pageSize - 1].page_unique : null,
    }
  }
  const field = query.sort === 'date_added_desc' ? 'date_added' : 'date_updated'
  items.sort((a, b) => b[field].localeCompare(a[field]) || byId(a, b))
  const start = (query.page - 1) * pageSize
  return {
    api_version,
    current_page: query.page,
    total: items.length,
    max_pages: Math.max(1, Math.ceil(items.length / pageSize)),
    next_cursor: null,
    products: items.slice(start, start + pageSize),
  }
}
