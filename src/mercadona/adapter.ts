// Traduce las fichas de la copia de datania (API no oficial de Mercadona) a catalog_products
// (migración 0013). Funciones puras y sin imports: las usa también el importador desde Node
// (scripts/importar-catalogo.mjs). Lo que falta o no se entiende queda en null; nunca se adivina.

export type ReferenceUnit = 'kg' | 'l' | 'docena' | 'ud'
export type UsableBasis = 'contenido' | 'escurrido' | 'aproximado'

/** Fila de catalog_products (sin import_id ni fechas de control). */
export type CatalogProduct = {
  context: string
  id: string
  name: string
  brand: string | null
  category_id: number
  category: string | null
  packaging: string | null
  selling_method: 'envase' | 'granel'
  size: number | null
  size_format: string | null
  approx_size: boolean
  is_pack: boolean
  pack_size: number | null
  total_units: number | null
  drained_weight: number | null
  usable_qty: number | null
  usable_unit: 'g' | 'ml' | 'ud' | null
  usable_basis: UsableBasis | null
  min_amount: number | null
  step: number | null
  pack_price: number | null
  reference_price: number | null
  reference_unit: ReferenceUnit | null
  bulk_price: number | null
  published: boolean
  unavailable_from: string | null
  unavailable_weekdays: number[]
  thumbnail_url: string | null
  photo_url: string | null
  share_url: string | null
  search: string
  price_date: string
}

export type ProductContext = { context: string; categoryId: number; category: string; priceDate: string }
export type Adapted = { ok: true; product: CatalogProduct } | { ok: false; id: string | null; error: string }

const PHOTO_HOST = 'prod-mercadona.imgix.net'

/** Minúsculas, sin tildes y con un solo espacio: para buscar. */
export function searchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : null)
const round = (n: number) => Math.round(n * 1000) / 1000

/** Solo fotos HTTPS del servidor de imágenes de Mercadona; con otro tamaño si se pide. */
export function photoUrl(url: unknown, size?: number): string | null {
  if (typeof url !== 'string') return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.hostname !== PHOTO_HOST || !u.pathname.startsWith('/images/')) return null
  if (size) {
    u.searchParams.set('fit', 'crop')
    u.searchParams.set('w', String(size))
    u.searchParams.set('h', String(size))
  }
  return u.toString()
}

export function referenceUnit(format: unknown): ReferenceUnit | null {
  switch (typeof format === 'string' ? format.toLowerCase() : null) {
    case 'kg':
      return 'kg'
    case 'l':
      return 'l'
    case 'dc':
    case 'dz':
      return 'docena'
    case 'ud':
    case 'u':
      return 'ud'
    default:
      return null
  }
}

/** Lo aprovechable de un envase en la unidad de las recetas (g, ml o ud). */
export function usable(p: {
  selling_method: 'envase' | 'granel'
  size: number | null
  size_format: string | null
  approx_size: boolean
  drained_weight: number | null
}): { qty: number | null; unit: 'g' | 'ml' | 'ud' | null; basis: UsableBasis | null } {
  const none = { qty: null, unit: null, basis: null }
  if (p.selling_method === 'granel') return none
  if (p.drained_weight !== null && p.drained_weight > 0) return { qty: round(p.drained_weight * 1000), unit: 'g', basis: 'escurrido' }
  if (p.size === null || p.size <= 0) return none
  const basis: UsableBasis = p.approx_size ? 'aproximado' : 'contenido'
  switch (p.size_format?.toLowerCase()) {
    case 'kg':
      return { qty: round(p.size * 1000), unit: 'g', basis }
    case 'g':
      return { qty: round(p.size), unit: 'g', basis }
    case 'l':
      return { qty: round(p.size * 1000), unit: 'ml', basis }
    case 'ml':
      return { qty: round(p.size), unit: 'ml', basis }
    case 'ud':
      return { qty: p.size, unit: 'ud', basis }
    default:
      return none
  }
}

export function adaptProduct(raw: unknown, ctx: ProductContext): Adapted {
  if (!raw || typeof raw !== 'object') return { ok: false, id: null, error: 'ficha vacía' }
  const r = raw as Record<string, unknown>
  const id = typeof r.id === 'string' || typeof r.id === 'number' ? String(r.id).trim() : ''
  if (!id) return { ok: false, id: null, error: 'sin id' }
  const name = text(r.display_name)
  if (!name) return { ok: false, id, error: 'sin nombre' }
  const pi = r.price_instructions
  if (!pi || typeof pi !== 'object') return { ok: false, id, error: 'sin precios' }
  const p = pi as Record<string, unknown>
  if (p.selling_method !== 0 && p.selling_method !== 1) return { ok: false, id, error: `método de venta desconocido (${String(p.selling_method)})` }
  const selling_method = p.selling_method === 1 ? 'granel' : 'envase'
  const bulk = selling_method === 'granel'

  const size = num(p.unit_size)
  const size_format = text(p.size_format)
  const approx_size = p.approx_size === true || r.is_variable_weight === true
  const drained_weight = num(p.drained_weight)
  const use = usable({ selling_method, size, size_format, approx_size, drained_weight })
  // «100 g» y «100 ml» se pasan a kg y l (×10) para comparar todo con la misma medida.
  const per100 = typeof p.reference_format === 'string' ? p.reference_format.replace(/\s+/g, '').toLowerCase() : null
  const rawReference = num(p.reference_price)
  const reference_price = rawReference !== null && (per100 === '100g' || per100 === '100ml') ? round(rawReference * 10) : rawReference
  const pack_price = bulk ? null : num(p.unit_price)
  if (pack_price === null && reference_price === null) return { ok: false, id, error: 'sin ningún precio' }

  const thumb = photoUrl(r.thumbnail)
  const weekdays = Array.isArray(r.unavailable_weekdays) ? r.unavailable_weekdays.filter((d): d is number => Number.isInteger(d)) : []

  return {
    ok: true,
    product: {
      context: ctx.context,
      id,
      name,
      brand: text(r.brand),
      category_id: ctx.categoryId,
      category: ctx.category,
      packaging: text(r.packaging),
      selling_method,
      size,
      size_format,
      approx_size,
      is_pack: p.is_pack === true,
      pack_size: num(p.pack_size),
      total_units: num(p.total_units),
      drained_weight,
      usable_qty: use.qty,
      usable_unit: use.unit,
      usable_basis: use.basis,
      min_amount: bulk ? num(p.min_bunch_amount) : null,
      step: bulk ? num(p.increment_bunch_amount) : null,
      pack_price,
      reference_price,
      reference_unit: per100 === '100g' ? 'kg' : per100 === '100ml' ? 'l' : referenceUnit(p.reference_format),
      bulk_price: num(p.bulk_price),
      published: r.published !== false,
      unavailable_from: text(r.unavailable_from),
      unavailable_weekdays: weekdays,
      thumbnail_url: thumb,
      photo_url: thumb ? photoUrl(thumb, 600) : null,
      share_url: typeof r.share_url === 'string' && r.share_url.startsWith('https://tienda.mercadona.es/') ? r.share_url : null,
      search: searchText(name),
      price_date: ctx.priceDate,
    },
  }
}

// ── Importación ─────────────────────────────────────────────────────────────────────────────────

/** Categorías de primer nivel de comida y bebida (categories.json): de 1 a 19. Sin droguería, bebé ni mascotas. */
export const FOOD_CATEGORY_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]

type Tree = { results?: unknown } | unknown[]
export type Subcategory = { id: number; name: string; parent: string }

/** Subcategorías (las que tienen archivo categories/<id>.json) de las secciones elegidas. */
export function subcategories(tree: Tree, topIds = FOOD_CATEGORY_IDS): Subcategory[] {
  const list = Array.isArray(tree) ? tree : Array.isArray((tree as { results?: unknown }).results) ? ((tree as { results: unknown[] }).results) : null
  if (!list) throw new Error('categories.json no tiene la forma esperada')
  const out: Subcategory[] = []
  for (const top of list as { id: number; name: string; categories?: { id: number; name: string }[] }[]) {
    if (!topIds.includes(top.id)) continue
    for (const sub of top.categories ?? []) out.push({ id: sub.id, name: sub.name, parent: top.name })
  }
  if (out.length === 0) throw new Error('No hay subcategorías de comida en categories.json')
  return out
}

export type ImportResult = { products: CatalogProduct[]; invalid: { id: string | null; error: string }[]; categoryIds: number[] }

/** Ids únicos de fichas rechazadas (sin nulos), para que la activación no las confunda con ausencias. */
export function invalidProductIds(invalid: { id: string | null }[]): string[] {
  return [...new Set(invalid.flatMap((x) => (x.id ? [x.id] : [])))]
}

/**
 * Junta los productos de todas las subcategorías. Todo o nada: si falta una sola categoría
 * (descarga fallida o archivo raro), se lanza un error y no se importa nada.
 */
export function collectProducts(
  subs: Subcategory[],
  files: Map<number, unknown>,
  opts: { context: string; priceDate: string; maxInvalidShare?: number },
): ImportResult {
  const missing = subs.filter((s) => !files.has(s.id) || files.get(s.id) instanceof Error)
  if (missing.length) throw new Error(`Faltan ${missing.length} categorías (${missing.map((s) => s.id).join(', ')}): no se importa nada`)
  const seen = new Map<string, CatalogProduct>()
  const invalid: ImportResult['invalid'] = []
  for (const sub of subs) {
    const file = files.get(sub.id) as { categories?: { name?: string; products?: unknown[] }[] }
    if (!file || !Array.isArray(file.categories)) throw new Error(`La categoría ${sub.id} no tiene la forma esperada: no se importa nada`)
    for (const group of file.categories) {
      for (const raw of group.products ?? []) {
        const a = adaptProduct(raw, { context: opts.context, categoryId: sub.id, category: `${sub.parent} › ${sub.name}`, priceDate: opts.priceDate })
        if (!a.ok) invalid.push({ id: a.id, error: a.error })
        else if (!seen.has(a.product.id)) seen.set(a.product.id, a.product)
      }
    }
  }
  const products = [...seen.values()]
  const total = products.length + invalid.length
  if (products.length === 0) throw new Error('No ha llegado ningún producto válido')
  if (invalid.length / total > (opts.maxInvalidShare ?? 0.05)) {
    throw new Error(`${invalid.length} de ${total} fichas no se entienden: no se importa nada`)
  }
  return { products, invalid, categoryIds: subs.map((s) => s.id) }
}
