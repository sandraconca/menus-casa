// Acceso a la tabla dishes. Las políticas RLS ya limitan los datos al hogar del usuario.
import { normalizeName, type Dish, type DishFields } from './catalog'
import { supabase } from './supabase'

const COLUMNS =
  'id, name, slot_fit, carb, protein, veg_level, heaviness, effort, main_ingredient, tags, preference, notes, active, role, ingredients_status, servings_base, recipe_steps, ai_created_at'

/** Traduce los errores de Supabase a un mensaje para la pantalla. */
function fail(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new Error('Ya hay un plato con ese nombre.')
  throw new Error(`No se ha podido guardar: ${error.message}`)
}

export async function listDishes(householdId: string): Promise<Dish[]> {
  const { data, error } = await supabase.from('dishes').select(COLUMNS).eq('household_id', householdId)
  if (error) throw new Error(`No se han podido cargar los platos: ${error.message}`)
  return (data as Dish[]).sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export async function getDish(id: string): Promise<Dish | null> {
  const { data, error } = await supabase.from('dishes').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) throw new Error(`No se ha podido cargar el plato: ${error.message}`)
  return data as Dish | null
}

/** Crea el plato y devuelve su id. */
export async function createDish(householdId: string, dish: DishFields): Promise<string> {
  const { data, error } = await supabase.from('dishes').insert({ ...dish, household_id: householdId }).select('id').single()
  if (error) fail(error)
  return (data as { id: string }).id
}

/** Nombre, pasos y estado de los ingredientes (editor del plato). */
export async function updateDishRecipe(
  id: string,
  patch: Pick<Dish, 'name' | 'recipe_steps' | 'ingredients_status'>,
): Promise<void> {
  const { error } = await supabase.from('dishes').update(patch).eq('id', id)
  if (error) fail(error)
}

export async function updateDish(id: string, dish: DishFields): Promise<void> {
  const { error } = await supabase.from('dishes').update(dish).eq('id', id)
  if (error) fail(error)
}

export async function setDishActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from('dishes').update({ active }).eq('id', id)
  if (error) fail(error)
}

/**
 * Separa los platos a importar en nuevos y existentes (mismo nombre normalizado).
 * Los existentes conservan su nombre tal como estaba escrito, y su tipo si `keepRole` (CSV sin columna «tipo»).
 */
export function planImport(existing: Pick<Dish, 'id' | 'name' | 'role'>[], dishes: DishFields[], keepRole = false) {
  const byName = new Map(existing.map((d) => [normalizeName(d.name), d]))
  const toInsert: DishFields[] = []
  const toUpdate: (DishFields & { id: string })[] = []
  for (const dish of dishes) {
    const match = byName.get(normalizeName(dish.name))
    if (match) toUpdate.push({ ...dish, id: match.id, name: match.name, ...(keepRole ? { role: match.role } : {}) })
    else toInsert.push(dish)
  }
  return { toInsert, toUpdate }
}

/** Importa platos: crea los nuevos y actualiza los que ya existen. */
export async function importDishes(householdId: string, dishes: DishFields[], keepRole = false) {
  const existing = await listDishes(householdId)
  const { toInsert, toUpdate } = planImport(existing, dishes, keepRole)
  if (toInsert.length) {
    const { error } = await supabase.from('dishes').insert(toInsert.map((d) => ({ ...d, household_id: householdId })))
    if (error) fail(error)
  }
  if (toUpdate.length) {
    const { error } = await supabase
      .from('dishes')
      .upsert(toUpdate.map((d) => ({ ...d, household_id: householdId })), { onConflict: 'id' })
    if (error) fail(error)
  }
  return { inserted: toInsert.length, updated: toUpdate.length }
}
