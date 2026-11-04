// Acceso a shopping_lists, shopping_list_ingredients y shopping_list_extras (migración 0012).
// Solo se guardan decisiones y lo añadido a mano; lo que pide el menú se calcula en src/shopping.
import type { Decision, Extra } from '../shopping/list'
import type { Section } from './recipes'
import { supabase } from './supabase'

export type ShoppingListRow = { id: string; menu_id: string; diners: number }
export type DecisionRow = Decision & { ingredient_id: string }

function fail(what: string, error: { message: string }): never {
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

const DECISION_COLUMNS = 'ingredient_id, have_qty, have_unit, have_all, bought, bought_qty, excluded, wanted, product_id, product_state'
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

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
  const { data, error } = await supabase.from('shopping_list_ingredients').select(DECISION_COLUMNS).eq('list_id', listId)
  if (error) fail('cargar la lista', error)
  return (data as DecisionRow[]).map((d) => ({ ...d, have_qty: num(d.have_qty), bought_qty: num(d.bought_qty) }))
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

export async function listExtras(listId: string): Promise<Extra[]> {
  const { data, error } = await supabase
    .from('shopping_list_extras')
    .select('id, name, section, bought')
    .eq('list_id', listId)
    .order('created_at')
  if (error) fail('cargar lo añadido a mano', error)
  return data as Extra[]
}

export async function addExtra(householdId: string, listId: string, name: string, section: Section): Promise<Extra> {
  const { data, error } = await supabase
    .from('shopping_list_extras')
    .insert({ household_id: householdId, list_id: listId, name, section })
    .select('id, name, section, bought')
    .single()
  if (error) fail('añadirlo a la lista', error)
  return data as Extra
}

export async function setExtraBought(id: string, bought: boolean): Promise<void> {
  const { error } = await supabase.from('shopping_list_extras').update({ bought }).eq('id', id)
  if (error) fail('guardar el cambio', error)
}

export async function removeExtra(id: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_extras').delete().eq('id', id)
  if (error) fail('quitarlo de la lista', error)
}
