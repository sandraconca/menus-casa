// Catálogo de Mercadona (solo lectura) y producto habitual del hogar (migración 0013).
import { searchText, type CatalogProduct } from '../mercadona/adapter'
import type { Habitual } from '../shopping/products'
import { supabase } from './supabase'

/** De qué copia salen los precios. Hoy solo hay una: la de datania, sin almacén conocido. */
export const CATALOG_CONTEXT = 'datania'

export type CatalogRow = CatalogProduct & { absent_since: string | null }
export type CatalogInfo = { source_date: string; warehouse: string | null; product_count: number | null }

function fail(what: string, error: { message: string }): never {
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

const NUMERIC = ['size', 'pack_size', 'total_units', 'drained_weight', 'usable_qty', 'min_amount', 'step', 'pack_price', 'reference_price', 'bulk_price'] as const
const toRow = (r: Record<string, unknown>) => {
  const out = { ...r } as Record<string, unknown>
  for (const k of NUMERIC) out[k] = r[k] === null || r[k] === undefined ? null : Number(r[k])
  return out as CatalogRow
}

/** Última importación válida (fecha de los precios). null si aún no se ha importado nada. */
export async function catalogInfo(): Promise<CatalogInfo | null> {
  const { data, error } = await supabase
    .from('catalog_imports')
    .select('source_date, warehouse, product_count')
    .eq('context', CATALOG_CONTEXT)
    .eq('status', 'valida')
    .order('finished_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) fail('consultar el catálogo', error)
  return data as CatalogInfo | null
}

export async function getProducts(ids: string[]): Promise<Map<string, CatalogRow>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await supabase.from('catalog_products').select('*').eq('context', CATALOG_CONTEXT).in('id', ids)
  if (error) fail('cargar los productos', error)
  return new Map((data as Record<string, unknown>[]).map((r) => [String(r.id), toRow(r)]))
}

/** Palabras para buscar, en singular para que «patatas» encuentre «Patata» y «macarrones», «Macarrón». */
export function searchWords(term: string): string[] {
  return searchText(term)
    .replace(/[%_(),.*\\]/g, ' ')
    .split(' ')
    .filter((w) => w.length >= 2)
    .map((w) => (w.length > 4 && /[rnld]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .slice(0, 4)
}

/**
 * Busca por palabras (todas tienen que estar en el nombre). No elige nada:
 * devuelve candidatos ordenados, primero los que tienen las palabras en el nombre.
 */
export async function searchProducts(term: string): Promise<CatalogRow[]> {
  const words = searchWords(term)
  if (words.length === 0) return []
  let q = supabase.from('catalog_products').select('*').eq('context', CATALOG_CONTEXT).is('absent_since', null)
  for (const w of words) q = q.ilike('search', `%${w}%`)
  const { data, error } = await q.order('name').limit(60)
  if (error) fail('buscar en el catálogo', error)
  const rows = (data as Record<string, unknown>[]).map(toRow)
  const score = (r: CatalogRow) => {
    const name = searchText(r.name)
    const inName = words.filter((w) => name.includes(w)).length
    return (name.startsWith(words[0]) ? 100 : 0) + inName * 10 - name.length / 100
  }
  return rows.sort((a, b) => score(b) - score(a)).slice(0, 40)
}

export async function listHabituals(householdId: string): Promise<Habitual[]> {
  const { data, error } = await supabase.from('household_products').select('ingredient_id, product_id, piece_grams').eq('household_id', householdId)
  if (error) fail('cargar los productos habituales', error)
  return (data as Habitual[]).map((h) => ({ ...h, piece_grams: h.piece_grams === null ? null : Number(h.piece_grams) }))
}

export async function saveHabitual(householdId: string, ingredientId: string, productId: string): Promise<void> {
  const { error } = await supabase
    .from('household_products')
    .upsert(
      { household_id: householdId, ingredient_id: ingredientId, product_id: productId, updated_at: new Date().toISOString() },
      { onConflict: 'household_id,ingredient_id' },
    )
  if (error) fail('guardar el producto habitual', error)
}
