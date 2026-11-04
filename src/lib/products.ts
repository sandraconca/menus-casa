// Catálogo de Mercadona (solo lectura) y producto habitual del hogar (migración 0013).
import type { CatalogProduct } from '../mercadona/adapter'
import { parseSearch, rankProducts, type SearchResults } from '../mercadona/search'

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

/** Palabras del nombre, normalizadas y en singular (sin las vacías). */
export function searchWords(term: string): string[] {
  return parseSearch(term).tokens
}

async function fetchProducts(terms: string[], mode: 'all' | 'any', limit: number): Promise<CatalogRow[]> {
  if (terms.length === 0) return []
  let q = supabase
    .from('catalog_products')
    .select('*')
    .eq('context', CATALOG_CONTEXT)
    .is('absent_since', null)
    .eq('published', true)
  if (mode === 'all') {
    for (const t of terms) q = q.ilike('search', `%${t}%`)
  } else {
    q = q.or(terms.flatMap((t) => [`search.ilike.%${t}%`, `category.ilike.%${t}%`]).join(','))
  }
  const { data, error } = await q.order('name').limit(limit)
  if (error) fail('buscar en el catálogo', error)
  return (data as Record<string, unknown>[]).map(toRow)
}

/**
 * Busca primero por las palabras que deben aparecer y, si no hay suficientes coincidencias
 * adecuadas, amplía a cualquier término/alias/sinónimo. Ordena por relevancia antes de recortar.
 * No elige nada: devuelve coincidencias y alternativas para revisar.
 */
export async function searchProducts(
  term: string,
  opts: { aliases?: string[]; section?: string | null; broaden?: boolean } = {},
): Promise<SearchResults<CatalogRow>> {
  const query = parseSearch(term, opts.aliases ?? [], opts.section ?? null)
  if (query.terms.length === 0) return { adequate: [], alternatives: [], terms: [], broadened: false }

  const specificTerms = query.required.length ? query.required : query.tokens
  const specific = await fetchProducts(specificTerms, 'all', 120)
  let results = rankProducts(specific, query)

  if (opts.broaden || results.adequate.length < 3) {
    const broad = await fetchProducts(query.terms, 'any', 400)
    results = rankProducts([...specific, ...broad], query)
    results.broadened = true
  }
  return results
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
