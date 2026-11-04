// Acceso a ingredients y dish_ingredients (migración 0010). Las políticas RLS limitan los datos al hogar.
import type { IngredientsStatus, DishIngredient, Ingredient, RecipeImportPlan, Section, Unit } from './recipes'
import { ingredientKey } from './recipes'
import { cleanName } from './catalog'
import { supabase } from './supabase'

function fail(what: string, error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new Error(`No se ha podido ${what}: ya existe.`)
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

const LINK_COLUMNS = 'id, dish_id, ingredient_id, quantity, unit, note'

export async function listIngredients(householdId: string): Promise<Ingredient[]> {
  const { data, error } = await supabase
    .from('ingredients')
    .select('id, name, name_norm, section, is_basic, aliases')
    .eq('household_id', householdId)
  if (error) fail('cargar los ingredientes', error)
  return (data as Ingredient[]).sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export async function createIngredient(
  householdId: string,
  fields: { name: string; section: Section; is_basic: boolean },
): Promise<Ingredient> {
  const name = cleanName(fields.name)
  const { data, error } = await supabase
    .from('ingredients')
    .insert({ ...fields, name, name_norm: ingredientKey(name), household_id: householdId })
    .select('id, name, name_norm, section, is_basic, aliases')
    .single()
  if (error) fail('crear el ingrediente', error)
  return data as Ingredient
}

export async function listDishIngredients(dishId: string): Promise<DishIngredient[]> {
  const { data, error } = await supabase.from('dish_ingredients').select(LINK_COLUMNS).eq('dish_id', dishId)
  if (error) fail('cargar los ingredientes del plato', error)
  return (data as DishIngredient[]).map((d) => ({ ...d, quantity: d.quantity === null ? null : Number(d.quantity) }))
}

export async function addDishIngredient(
  householdId: string,
  dishId: string,
  ingredientId: string,
  quantity: number | null,
  unit: Unit | null,
  note: string | null = null,
): Promise<DishIngredient> {
  const { data, error } = await supabase
    .from('dish_ingredients')
    .insert({ household_id: householdId, dish_id: dishId, ingredient_id: ingredientId, quantity, unit, note })
    .select(LINK_COLUMNS)
    .single()
  if (error) fail('añadir el ingrediente', error)
  return data as DishIngredient
}

export async function updateDishIngredient(
  id: string,
  patch: Partial<Pick<DishIngredient, 'quantity' | 'unit' | 'note'>>,
): Promise<void> {
  const { error } = await supabase.from('dish_ingredients').update(patch).eq('id', id)
  if (error) fail('guardar el ingrediente', error)
}

export async function removeDishIngredient(id: string): Promise<void> {
  const { error } = await supabase.from('dish_ingredients').delete().eq('id', id)
  if (error) fail('quitar el ingrediente', error)
}

export async function setIngredientsStatus(dishId: string, status: IngredientsStatus): Promise<void> {
  const { error } = await supabase.from('dishes').update({ ingredients_status: status }).eq('id', dishId)
  if (error) fail('cambiar el estado de los ingredientes', error)
}

/**
 * Importa recetas (ver planRecipeImport): crea los ingredientes nuevos y sustituye la composición de los
 * platos pendientes. Repetirla con el mismo archivo deja lo mismo.
 */
export async function importRecipes(householdId: string, plan: RecipeImportPlan): Promise<void> {
  if (plan.newIngredients.length) {
    const { error } = await supabase
      .from('ingredients')
      .insert(plan.newIngredients.map((i) => ({ ...i, household_id: householdId })))
    if (error) fail('crear los ingredientes', error)
  }
  const all = await listIngredients(householdId)
  const idOf = new Map(all.map((i) => [i.name_norm, i.id]))

  if (!plan.dishIds.length) return
  const { error: delError } = await supabase.from('dish_ingredients').delete().in('dish_id', plan.dishIds)
  if (delError) fail('sustituir los ingredientes', delError)
  const rows = plan.rows.map((r) => ({
    household_id: householdId,
    dish_id: r.dishId,
    ingredient_id: idOf.get(r.ingredient.key)!,
    quantity: r.quantity,
    unit: r.unit,
    note: r.note,
  }))
  const { error } = await supabase.from('dish_ingredients').insert(rows)
  if (error) fail('guardar los ingredientes', error)
  const { error: stError } = await supabase.from('dishes').update({ ingredients_status: 'pendiente' }).in('id', plan.dishIds)
  if (stError) fail('marcar los platos como pendientes', stError)
}

/** Todos los enlaces plato–ingrediente del hogar (solo ids): para contar en cuántos platos sale cada uno. */
export async function listIngredientUses(householdId: string): Promise<{ ingredient_id: string }[]> {
  const { data, error } = await supabase.from('dish_ingredients').select('ingredient_id').eq('household_id', householdId)
  if (error) fail('cargar los ingredientes', error)
  return data as { ingredient_id: string }[]
}

/** Ingredientes de varios platos a la vez (lista de la compra). */
export async function listLinksForDishes(dishIds: string[]): Promise<DishIngredient[]> {
  if (!dishIds.length) return []
  const { data, error } = await supabase.from('dish_ingredients').select(LINK_COLUMNS).in('dish_id', dishIds)
  if (error) fail('cargar los ingredientes de la semana', error)
  return (data as DishIngredient[]).map((d) => ({ ...d, quantity: d.quantity === null ? null : Number(d.quantity) }))
}
