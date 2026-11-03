// Acceso a weekly_menus, menu_slots, rules y default_slots. Las políticas RLS limitan los datos al hogar.
import type { HistoryEntry, Rule, Slot } from '../generator'
import type { WeekRecord } from './history'
import type { DefaultState, RestorePlan } from './settings'
import { supabase } from './supabase'
import { addDays, type DefaultSlot } from './week'

export type Menu = { id: string; week_start: string; seed: number | null; score: number | null }

type SlotRow = {
  date: string
  meal: Slot['meal']
  status: Slot['status']
  dish_id: string | null
  side_dish_id: string | null
  locked: boolean
}

const toSlot = (r: SlotRow): Slot => ({
  date: r.date,
  meal: r.meal,
  status: r.status,
  dishId: r.dish_id,
  sideDishId: r.side_dish_id,
  locked: r.locked,
})

/** Semanas anteriores (y la siguiente) que se pasan al generador como historial. */
export const HISTORY_WEEKS = 4

function fail(what: string, error: { message: string }): never {
  throw new Error(`No se ha podido ${what}: ${error.message}`)
}

export async function listRules(householdId: string): Promise<Rule[]> {
  const { data, error } = await supabase
    .from('rules')
    .select('id, code, label, kind, params, weight, active')
    .eq('household_id', householdId)
  if (error) fail('cargar las reglas', error)
  return data as Rule[]
}

export async function listDefaultSlots(householdId: string): Promise<DefaultSlot[]> {
  const { data, error } = await supabase.from('default_slots').select('weekday, meal, status').eq('household_id', householdId)
  if (error) fail('cargar las comidas fuera fijas', error)
  return data as DefaultSlot[]
}

/** Cambia una regla (interruptor, valor, importancia o params). */
export async function updateRule(id: string, patch: Partial<Omit<Rule, 'id' | 'code'>>): Promise<void> {
  const { error } = await supabase.from('rules').update(patch).eq('id', id)
  if (error) fail('guardar la regla', error)
}

/** Aplica «Restaurar valores por defecto» (ver restorePlan en settings.ts). */
export async function restoreRules(householdId: string, plan: RestorePlan): Promise<void> {
  for (const u of plan.updates) await updateRule(u.id, u.patch)
  if (plan.inserts.length) {
    const rows = plan.inserts.map(({ code, label, kind, params, weight, active }) => ({ household_id: householdId, code, label, kind, params, weight, active }))
    const { error } = await supabase.from('rules').insert(rows)
    if (error) fail('restaurar las reglas', error)
  }
  if (plan.deletes.length) {
    const { error } = await supabase.from('rules').delete().in('id', plan.deletes)
    if (error) fail('restaurar las reglas', error)
  }
}

/** Plantilla de comidas fuera: 'casa' borra la fila; fuera/libre la crea o la cambia. */
export async function setDefaultSlot(householdId: string, weekday: number, meal: Slot['meal'], state: DefaultState): Promise<void> {
  const match = { household_id: householdId, weekday, meal }
  const { error } =
    state === 'casa'
      ? await supabase.from('default_slots').delete().match(match)
      : await supabase.from('default_slots').upsert({ ...match, status: state }, { onConflict: 'household_id,weekday,meal' })
  if (error) fail('guardar las comidas fuera fijas', error)
}

/** La semana guardada (menú y huecos), o null si aún no existe. */
export async function loadWeek(householdId: string, weekStart: string): Promise<{ menu: Menu; slots: Slot[] } | null> {
  const { data: menu, error } = await supabase
    .from('weekly_menus')
    .select('id, week_start, seed, score')
    .eq('household_id', householdId)
    .eq('week_start', weekStart)
    .maybeSingle()
  if (error) fail('cargar la semana', error)
  if (!menu) return null
  const { data: rows, error: e2 } = await supabase
    .from('menu_slots')
    .select('date, meal, status, dish_id, side_dish_id, locked')
    .eq('menu_id', menu.id)
  if (e2) fail('cargar la semana', e2)
  return { menu: menu as Menu, slots: (rows as SlotRow[]).map(toSlot) }
}

/** Platos comidos (o previstos) en las semanas de alrededor, sin contar la propia semana. */
export async function loadHistory(weekStart: string): Promise<HistoryEntry[]> {
  const from = addDays(weekStart, -7 * HISTORY_WEEKS)
  const to = addDays(weekStart, 13)
  const { data, error } = await supabase
    .from('menu_slots')
    .select('date, meal, dish_id')
    .eq('status', 'planificado')
    .not('dish_id', 'is', null)
    .gte('date', from)
    .lte('date', to)
  if (error) fail('cargar las semanas anteriores', error)
  const end = addDays(weekStart, 6)
  return (data as { date: string; meal: Slot['meal']; dish_id: string }[])
    .filter((r) => r.date < weekStart || r.date > end)
    .map((r) => ({ date: r.date, meal: r.meal, dishId: r.dish_id }))
}

/**
 * Crea la fila de la semana. Si ya existe (el otro móvil la acaba de crear) devuelve null en vez de
 * fallar: quien llama recarga la existente.
 */
export async function createMenu(
  householdId: string,
  weekStart: string,
  seed: number | null,
  score: number,
): Promise<Menu | null> {
  const { data, error } = await supabase
    .from('weekly_menus')
    .insert({ household_id: householdId, week_start: weekStart, seed, score })
    .select('id, week_start, seed, score')
    .single()
  if (error?.code === '23505') return null
  if (error) fail('crear la semana', error)
  return data as Menu
}

/** La fila de la semana, creándola si no existe (también si el otro móvil la crea a la vez). */
export async function ensureMenu(householdId: string, weekStart: string, score: number): Promise<Menu> {
  const saved = await loadWeek(householdId, weekStart)
  if (saved) return saved.menu
  const created = await createMenu(householdId, weekStart, null, score)
  if (created) return created
  const again = await loadWeek(householdId, weekStart)
  if (!again) throw new Error('No se ha podido crear la semana.')
  return again.menu
}

/** Todas las semanas guardadas con sus huecos (para el Historial). */
export async function listWeeks(householdId: string): Promise<WeekRecord[]> {
  const { data: menus, error } = await supabase
    .from('weekly_menus')
    .select('id, week_start')
    .eq('household_id', householdId)
  if (error) fail('cargar el historial', error)
  if (!menus.length) return []
  const { data: rows, error: e2 } = await supabase
    .from('menu_slots')
    .select('menu_id, date, meal, status, dish_id, side_dish_id, locked')
    .in('menu_id', menus.map((m) => m.id))
  if (e2) fail('cargar el historial', e2)
  return menus.map((m) => ({
    menuId: m.id,
    weekStart: m.week_start,
    slots: (rows as (SlotRow & { menu_id: string })[]).filter((r) => r.menu_id === m.id).map(toSlot),
  }))
}

/** Guarda huecos (inserta o actualiza por fecha y toma). */
export async function saveSlots(menuId: string, slots: Slot[]): Promise<void> {
  if (!slots.length) return
  const rows = slots.map((s) => ({
    menu_id: menuId,
    date: s.date,
    meal: s.meal,
    status: s.status,
    dish_id: s.status === 'planificado' ? s.dishId : null,
    side_dish_id: s.status === 'planificado' && s.dishId ? (s.sideDishId ?? null) : null,
    locked: s.locked,
  }))
  const { error } = await supabase.from('menu_slots').upsert(rows, { onConflict: 'menu_id,date,meal' })
  if (error) fail('guardar la semana', error)
}

export async function saveMenuScore(menuId: string, score: number, seed?: number): Promise<void> {
  const { error } = await supabase
    .from('weekly_menus')
    .update(seed === undefined ? { score } : { score, seed })
    .eq('id', menuId)
  if (error) fail('guardar la nota de la semana', error)
}
