// Acceso a shopping_lists, shopping_list_ingredients y shopping_list_extras (migración 0012).
// Solo se guardan decisiones y lo añadido a mano; lo que pide el menú se calcula en src/shopping.
import type { Amount, Decision, Extra } from '../shopping/list'
import type { Equivalence, ManualPurchase, PurchaseUnit } from '../shopping/purchase'
import type { Unit } from './recipes'
import type { Section } from './recipes'
import { supabase } from './supabase'

export type ShoppingListRow = { id: string; menu_id: string; diners: number }
export type DecisionRow = Decision & { ingredient_id: string }
export type PurchaseRow = {
  context: string
  product_id: string
  buy_qty: number
  buy_unit: PurchaseUnit
  buy_format: string
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

const DECISION_COLUMNS =
  'ingredient_id, have_qty, have_unit, have_all, have_amounts, bought, bought_qty, bought_amounts, excluded, wanted, product_id, product_state'
const OLD_DECISION_COLUMNS =
  'ingredient_id, have_qty, have_unit, have_all, bought, bought_qty, excluded, wanted, product_id, product_state'
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/** jsonb → cantidades, ignorando filas viejas o mal formadas. */
function amounts(v: unknown): Amount[] | null {
  if (!Array.isArray(v)) return null
  return v
    .filter((x): x is { unit: Unit; quantity: number } => Boolean(x) && typeof x === 'object' && (x as { unit?: unknown }).unit !== undefined)
    .map((x) => ({ unit: x.unit, quantity: Number(x.quantity) }))
    .filter((x) => (x.unit === 'g' || x.unit === 'ml' || x.unit === 'ud') && Number.isFinite(x.quantity) && x.quantity >= 0)
}

export async function getShoppingList(menuId: string): Promise<ShoppingListRow | null> {
  const { data, error } = await supabase.from('shopping_lists').select('id, menu_id, diners').eq('menu_id', menuId).maybeSingle()
  if (error) fail('cargar la lista', error)
  return data as ShoppingListRow | null
}

/** La lista del menú, creándola si aún no existe (también si el otro móvil la crea a la vez). */
export async function ensureShoppingList(householdId: string, menuId: string): Promise<ShoppingListRow> {
  const saved = await getShoppingList(menuId)
  if (saved) return saved
  const { data, error } = await supabase
    .from('shopping_lists')
    .insert({ household_id: householdId, menu_id: menuId })
    .select('id, menu_id, diners')
    .single()
  if (error?.code === '23505') {
    const other = await getShoppingList(menuId)
    if (other) return other
  }
  if (error) fail('crear la lista', error)
  return data as ShoppingListRow
}

export async function listDecisions(listId: string): Promise<DecisionRow[]> {
  const first = await supabase.from('shopping_list_ingredients').select(DECISION_COLUMNS).eq('list_id', listId)
  let data: unknown[] | null = first.data as unknown[] | null
  let error = first.error
  // Mientras 0015 no esté aplicada, la lista de C2 sigue funcionando con las columnas antiguas.
  if (error && /have_amounts|bought_amounts/.test(error.message)) {
    const old = await supabase.from('shopping_list_ingredients').select(OLD_DECISION_COLUMNS).eq('list_id', listId)
    data = old.data as unknown[] | null
    error = old.error
  }
  if (error) fail('cargar la lista', error)
  return (data as unknown as DecisionRow[]).map((d) => ({
    ...d,
    have_qty: num(d.have_qty),
    bought_qty: num(d.bought_qty),
    have_amounts: amounts(d.have_amounts),
    bought_amounts: amounts(d.bought_amounts),
  }))
}

/** Guarda solo los campos que cambian: así no se pisa lo que acaba de tocar el otro móvil en otro campo. */
export async function saveDecision(householdId: string, listId: string, ingredientId: string, patch: Partial<Decision>): Promise<void> {
  const { error } = await supabase
    .from('shopping_list_ingredients')
    .upsert(
      { household_id: householdId, list_id: listId, ingredient_id: ingredientId, ...patch, updated_at: new Date().toISOString() },
      { onConflict: 'list_id,ingredient_id' },
    )
  if (error) fail('guardar el cambio', error)
}

/**
 * Fija el producto habitual en líneas que aún no tienen producto esta semana. Solo escribe donde
 * product_state sigue vacío: si el otro móvil ha elegido o quitado algo a la vez, eso se respeta.
 */
export async function applyHabituals(
  householdId: string,
  listId: string,
  items: { ingredientId: string; productId: string; existing: boolean }[],
): Promise<void> {
  const fresh = items.filter((i) => !i.existing)
  if (fresh.length) {
    const { error } = await supabase.from('shopping_list_ingredients').upsert(
      fresh.map((i) => ({ household_id: householdId, list_id: listId, ingredient_id: i.ingredientId, product_id: i.productId, product_state: 'habitual' })),
      { onConflict: 'list_id,ingredient_id', ignoreDuplicates: true },
    )
    if (error) fail('poner los productos habituales', error)
  }
  for (const i of items.filter((x) => x.existing)) {
    const { error } = await supabase
      .from('shopping_list_ingredients')
      .update({ product_id: i.productId, product_state: 'habitual', updated_at: new Date().toISOString() })
      .eq('list_id', listId)
      .eq('ingredient_id', i.ingredientId)
      .is('product_state', null)
    if (error) fail('poner los productos habituales', error)
  }
}

const EXTRA_COLUMNS = 'id, name, section, bought, product_id, context, buy_qty, buy_unit, buy_format, bought_qty'
const EXTRA_BASE_COLUMNS = 'id, name, section, bought'

const toExtra = (r: Record<string, unknown>): Extra => ({
  id: String(r.id),
  name: String(r.name),
  section: r.section as Section,
  bought: Boolean(r.bought),
  product_id: r.product_id ? String(r.product_id) : null,
  context: r.context ? String(r.context) : null,
  buy_qty: num(r.buy_qty),
  buy_unit: (r.buy_unit as Extra['buy_unit']) ?? null,
  buy_format: r.buy_format ? String(r.buy_format) : null,
  bought_qty: num(r.bought_qty),
})

export async function listExtras(listId: string): Promise<Extra[]> {
  const first = await supabase
    .from('shopping_list_extras')
    .select(EXTRA_COLUMNS)
    .eq('list_id', listId)
    .order('created_at')
  let data: unknown[] | null = first.data as unknown[] | null
  let error = first.error
  // Mientras 0016 no esté aplicada, los artículos de texto libre siguen funcionando.
  if (error && /product_id|buy_qty|buy_unit|buy_format|bought_qty/.test(error.message)) {
    const old = await supabase.from('shopping_list_extras').select(EXTRA_BASE_COLUMNS).eq('list_id', listId).order('created_at')
    data = old.data as unknown[] | null
    error = old.error
  }
  if (error) fail('cargar lo añadido a mano', error)
  return (data as Record<string, unknown>[]).map(toExtra)
}

export async function addExtra(householdId: string, listId: string, name: string, section: Section): Promise<Extra> {
  const { data, error } = await supabase
    .from('shopping_list_extras')
    .insert({ household_id: householdId, list_id: listId, name, section })
    .select(EXTRA_BASE_COLUMNS)
    .single()
  if (error) fail('añadirlo a la lista', error)
  return toExtra(data as Record<string, unknown>)
}

export type ProductExtraFields = {
  name: string
  section: Section
  productId: string
  context: string
  qty: number
  unit: Extra['buy_unit']
  format: string
}

export async function insertProductExtra(householdId: string, listId: string, e: ProductExtraFields): Promise<Extra> {
  const { data, error } = await supabase
    .from('shopping_list_extras')
    .insert({
      household_id: householdId,
      list_id: listId,
      name: e.name,
      section: e.section,
      product_id: e.productId,
      context: e.context,
      buy_qty: e.qty,
      buy_unit: e.unit,
      buy_format: e.format,
      bought_qty: null,
    })
    .select(EXTRA_COLUMNS)
    .single()
  if (error) fail('añadir el producto a la lista', error)
  return toExtra(data as Record<string, unknown>)
}

export async function updateExtra(
  id: string,
  patch: Partial<Pick<Extra, 'name' | 'section' | 'buy_qty' | 'buy_unit' | 'buy_format' | 'product_id' | 'context' | 'bought' | 'bought_qty'>>,
): Promise<void> {
  const { error } = await supabase.from('shopping_list_extras').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) fail('guardar el artículo añadido', error)
}

export async function setExtraBought(extra: Extra, bought: boolean): Promise<void> {
  const { error } = await supabase
    .from('shopping_list_extras')
    .update({ bought, bought_qty: bought ? extra.buy_qty : null, updated_at: new Date().toISOString() })
    .eq('id', extra.id)
  if (error) fail('guardar el cambio', error)
}

export async function removeExtra(id: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_extras').delete().eq('id', id)
  if (error) fail('quitarlo de la lista', error)
}

/** Cantidades manuales de la lista, por contexto y producto (0015). */
export async function listPurchases(listId: string): Promise<PurchaseRow[]> {
  const { data, error } = await supabase
    .from('shopping_purchases')
    .select('context, product_id, buy_qty, buy_unit, buy_format')
    .eq('list_id', listId)
  if (error) fail('cargar las cantidades de compra', error)
  return (data as PurchaseRow[]).map((p) => ({ ...p, buy_qty: Number(p.buy_qty) }))
}

export async function savePurchase(
  householdId: string,
  listId: string,
  context: string,
  productId: string,
  manual: ManualPurchase,
): Promise<void> {
  const { error } = await supabase.from('shopping_purchases').upsert(
    {
      household_id: householdId,
      list_id: listId,
      context,
      product_id: productId,
      buy_qty: manual.qty,
      buy_unit: manual.unit,
      buy_format: manual.format,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'list_id,context,product_id' },
  )
  if (error) fail('guardar la cantidad de compra', error)
}

export async function removePurchase(listId: string, context: string, productId: string): Promise<void> {
  const { error } = await supabase
    .from('shopping_purchases')
    .delete()
    .eq('list_id', listId)
    .eq('context', context)
    .eq('product_id', productId)
  if (error) fail('volver al cálculo automático', error)
}

/** Equivalencias revisadas del hogar (0015). */
export async function listEquivalences(householdId: string): Promise<Equivalence[]> {
  const { data, error } = await supabase
    .from('product_equivalences')
    .select('context, product_id, format, piece_grams')
    .eq('household_id', householdId)
  if (error) fail('cargar las equivalencias', error)
  return (data as { context: string; product_id: string; format: string; piece_grams: number }[]).map((e) => ({
    context: e.context,
    productId: e.product_id,
    format: e.format,
    pieceGrams: Number(e.piece_grams),
  }))
}

export async function saveEquivalence(householdId: string, equivalence: Equivalence): Promise<void> {
  const { error } = await supabase.from('product_equivalences').upsert(
    {
      household_id: householdId,
      context: equivalence.context,
      product_id: equivalence.productId,
      format: equivalence.format,
      piece_grams: equivalence.pieceGrams,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'household_id,context,product_id' },
  )
  if (error) fail('guardar la equivalencia', error)
}
