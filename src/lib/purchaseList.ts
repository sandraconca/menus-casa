// Lista permanente «Próxima compra»: independiente del menú semanal.
// Solo guarda producto/texto y estado; no cantidades de receta, envases ni equivalencias.
import type { CatalogRow } from './products'
import { supabase } from './supabase'
import type { Section } from './recipes'

export type PurchaseItemStatus = 'pending' | 'cart' | 'bought'

export type PurchaseItem = {
  id: string
  name: string
  section: Section
  product_id: string | null
  context: string | null
  status: PurchaseItemStatus
}

export type PurchaseListRow = { id: string; household_id: string; status: 'active' | 'completed'; completed_at: string | null }
export type PurchaseHistory = { list: PurchaseListRow; items: PurchaseItem[] }

export function textKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

const ITEM_COLUMNS = 'id, name, section, product_id, context, status'

function fail(what: string, error: { message: string }): never {
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

/** Lista activa del hogar; si dos móviles la crean a la vez, el índice único decide y se relee. */
export async function ensureActivePurchaseList(householdId: string): Promise<PurchaseListRow> {
  const current = await supabase
    .from('purchase_lists')
    .select('id, household_id, status, completed_at')
    .eq('household_id', householdId)
    .eq('status', 'active')
    .maybeSingle()
  if (current.data) return current.data as PurchaseListRow
  if (current.error) fail('cargar Próxima compra', current.error)

  const inserted = await supabase
    .from('purchase_lists')
    .insert({ household_id: householdId })
    .select('id, household_id, status, completed_at')
    .single()
  if (inserted.data) return inserted.data as PurchaseListRow
  if (inserted.error?.code === '23505') {
    const other = await supabase
      .from('purchase_lists')
      .select('id, household_id, status, completed_at')
      .eq('household_id', householdId)
      .eq('status', 'active')
      .maybeSingle()
    if (other.data) return other.data as PurchaseListRow
  }
  fail('crear Próxima compra', inserted.error ?? { message: 'sin respuesta' })
}

export async function listPurchaseItems(listId: string): Promise<PurchaseItem[]> {
  const { data, error } = await supabase
    .from('purchase_list_items')
    .select(ITEM_COLUMNS)
    .eq('list_id', listId)
    .order('created_at')
  if (error) fail('cargar los artículos', error)
  return (data as PurchaseItem[]).map((i) => ({ ...i, section: i.section as Section }))
}

export async function addProductItem(
  householdId: string,
  listId: string,
  product: CatalogRow,
  section: Section,
): Promise<void> {
  const { error } = await supabase.from('purchase_list_items').insert({
    household_id: householdId,
    list_id: listId,
    product_id: product.id,
    context: product.context,
    name: product.name,
    section,
    name_key: textKey(product.name),
  })
  // Ya existe: una lista, un producto.
  if (error && error.code !== '23505') fail('añadir el producto', error)
}

export async function addTextItem(
  householdId: string,
  listId: string,
  name: string,
  section: Section,
): Promise<void> {
  const clean = name.trim().replace(/\s+/g, ' ')
  const { error } = await supabase.from('purchase_list_items').insert({
    household_id: householdId,
    list_id: listId,
    name: clean,
    section,
    name_key: textKey(clean),
  })
  if (error && error.code !== '23505') fail('añadir el texto', error)
}

export async function setItemStatus(itemId: string, status: PurchaseItemStatus): Promise<void> {
  const { error } = await supabase
    .from('purchase_list_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', itemId)
  if (error) fail('guardar el estado', error)
}

/** Cambia de golpe el estado de varios artículos (Seleccionar todo / Quitar selección). */
export async function setItemsStatus(itemIds: string[], status: PurchaseItemStatus): Promise<void> {
  if (itemIds.length === 0) return
  const { error } = await supabase
    .from('purchase_list_items')
    .update({ status, updated_at: new Date().toISOString() })
    .in('id', itemIds)
  if (error) fail('guardar el estado', error)
}

export async function removePurchaseItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('purchase_list_items').delete().eq('id', itemId)
  if (error) fail('quitar el artículo', error)
}

/** Asocia un texto a un producto. Si el producto ya está en la lista, no crea otro artículo. */
export async function setItemProduct(item: PurchaseItem, listId: string, product: CatalogRow, section: Section): Promise<void> {
  const existing = await supabase
    .from('purchase_list_items')
    .select(ITEM_COLUMNS)
    .eq('list_id', listId)
    .eq('product_id', product.id)
    .neq('id', item.id)
    .maybeSingle()
  if (existing.data) {
    // El producto ya está en la lista: el texto deja de ser un artículo enviable.
    const { error } = await supabase.from('purchase_list_items').delete().eq('id', item.id)
    if (error) fail('unificar el producto', error)
    return
  }
  const { error } = await supabase
    .from('purchase_list_items')
    .update({
      name: product.name,
      section,
      product_id: product.id,
      context: product.context,
      name_key: textKey(product.name),
      updated_at: new Date().toISOString(),
    })
    .eq('id', item.id)
  if (error?.code === '23505') {
    // Carrera con otro móvil: el producto ya existe; se elimina el texto duplicado.
    await supabase.from('purchase_list_items').delete().eq('id', item.id)
    return
  }
  if (error) fail('asociar el producto', error)
}

export async function listPurchaseFavorites(householdId: string): Promise<{ product_id: string; name: string; section: Section }[]> {
  const { data, error } = await supabase
    .from('purchase_favorites')
    .select('product_id, name, section')
    .eq('household_id', householdId)
    .order('name')
  if (error) fail('cargar los habituales', error)
  return (data as { product_id: string; name: string; section: Section }[]).map((f) => ({ ...f, section: f.section as Section }))
}

export async function savePurchaseFavorite(householdId: string, product: CatalogRow, section: Section): Promise<void> {
  const { error } = await supabase.from('purchase_favorites').upsert(
    {
      household_id: householdId,
      product_id: product.id,
      context: product.context,
      name: product.name,
      section,
    },
    { onConflict: 'household_id,product_id' },
  )
  if (error) fail('guardar el habitual', error)
}

export async function removePurchaseFavorite(householdId: string, productId: string): Promise<void> {
  const { error } = await supabase
    .from('purchase_favorites')
    .delete()
    .eq('household_id', householdId)
    .eq('product_id', productId)
  if (error) fail('quitar el habitual', error)
}

export async function finishPurchase(listId: string, boughtItemIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('finish_purchase_list', {
    p_list: listId,
    p_bought: boughtItemIds,
  })
  if (error) fail('finalizar la compra', error)
  return String(data)
}

export async function listPurchaseHistory(householdId: string): Promise<PurchaseHistory[]> {
  const { data: lists, error } = await supabase
    .from('purchase_lists')
    .select('id, household_id, status, completed_at')
    .eq('household_id', householdId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(24)
  if (error) fail('cargar el historial', error)
  const result: PurchaseHistory[] = []
  for (const list of (lists ?? []) as PurchaseListRow[]) {
    const { data: items, error: itemError } = await supabase
      .from('purchase_list_items')
      .select(ITEM_COLUMNS)
      .eq('list_id', list.id)
      .eq('status', 'bought')
      .order('created_at')
    if (itemError) fail('cargar el historial', itemError)
    result.push({ list, items: (items ?? []) as PurchaseItem[] })
  }
  return result
}
