// Historial: resumen de las últimas semanas, cuadrícula 2 × 7, «Proponer» y «Repetir».
// Funciones puras (sin Supabase ni React), con tests en history.test.ts.
import { slotKey, type Slot } from '../generator'
import { dishCategory, type Category, type Dish } from './catalog'
import { addDays, newWeekSlots, weekdayIndex, type DefaultSlot } from './week'

/** Una semana guardada (weekly_menus + sus menu_slots). */
export type WeekRecord = { menuId: string; weekStart: string; slots: Slot[] }

/** Semanas que entran en el resumen como mucho. */
export const SUMMARY_WEEKS = 5

/**
 * Semanas para el Historial: la en curso aparte y las anteriores de la más reciente a la más antigua.
 * Las semanas futuras (ya generadas) no salen: están en Semana.
 */
export function splitWeeks(weeks: WeekRecord[], currentMonday: string) {
  const sorted = [...weeks].sort((a, b) => b.weekStart.localeCompare(a.weekStart))
  return {
    current: sorted.find((w) => w.weekStart === currentMonday) ?? null,
    past: sorted.filter((w) => w.weekStart < currentMonday),
  }
}

const eaten = (slots: Slot[]) => slots.filter((s) => s.status === 'planificado' && s.dishId)

export type Summary = {
  weeks: number
  homeMeals: number
  /** Comidas por categoría, de más a menos. */
  bars: { category: Category; n: number }[]
  /** Los 3 platos más repetidos (solo los que salen 2 veces o más). */
  top: { dish: Dish; times: number }[]
}

/** Resumen de `weeks` (las últimas semanas terminadas). Cuenta el plato principal, no el acompañamiento. */
export function summarize(weeks: WeekRecord[], dishes: Dish[]): Summary {
  const byId = new Map(dishes.map((d) => [d.id, d]))
  const perCategory = new Map<Category, number>()
  const times = new Map<string, number>()
  let homeMeals = 0
  for (const w of weeks) {
    for (const s of eaten(w.slots)) {
      const dish = byId.get(s.dishId!)
      if (!dish) continue
      homeMeals++
      const cat = dishCategory(dish.protein, dish.veg_level, dish.role)
      perCategory.set(cat, (perCategory.get(cat) ?? 0) + 1)
      times.set(dish.id, (times.get(dish.id) ?? 0) + 1)
    }
  }
  return {
    weeks: weeks.length,
    homeMeals,
    bars: [...perCategory].map(([category, n]) => ({ category, n })).sort((a, b) => b.n - a.n),
    top: [...times]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || byId.get(a[0])!.name.localeCompare(byId.get(b[0])!.name, 'es'))
      .slice(0, 3)
      .map(([id, n]) => ({ dish: byId.get(id)!, times: n })),
  }
}

/**
 * Platos activos (ni acompañamientos ni postres) que no salen en `weeks` ni en `upcoming` (la semana en curso y las
 * siguientes): candidatos a «Proponer».
 */
export function forgottenDishes(dishes: Dish[], weeks: WeekRecord[], upcoming: WeekRecord[]): Dish[] {
  const seen = new Set([...weeks, ...upcoming].flatMap((w) => eaten(w.slots).map((s) => s.dishId)))
  return dishes
    .filter((d) => d.active && d.role === 'plato' && !seen.has(d.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** Título de la lista de olvidados según cuántas semanas hay en el resumen. */
export function forgottenTitle(weeks: number): string {
  return weeks === 1 ? 'No los comisteis la última semana' : `Hace más de ${weeks} semanas que no los coméis`
}

export type Cell = { kind: 'plato'; category: Category; name: string } | { kind: 'fuera' } | { kind: 'libre' }

/** Cuadrícula 2 × 7: [comidas de lunes a domingo, cenas de lunes a domingo]. */
export function weekGrid(week: WeekRecord, dishes: Dish[]): [Cell[], Cell[]] {
  const byId = new Map(dishes.map((d) => [d.id, d]))
  const cell = (date: string, meal: Slot['meal']): Cell => {
    const s = week.slots.find((x) => x.date === date && x.meal === meal)
    if (s?.status === 'fuera') return { kind: 'fuera' }
    const dish = s?.status === 'planificado' && s.dishId ? byId.get(s.dishId) : undefined
    return dish ? { kind: 'plato', category: dishCategory(dish.protein, dish.veg_level, dish.role), name: dish.name } : { kind: 'libre' }
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.weekStart, i))
  return [days.map((d) => cell(d, 'comida')), days.map((d) => cell(d, 'cena'))]
}

/** "Pescado 3 · Legumbre 2 · Carne y ave 4 · Huevo 1" */
export function weekCounts(week: WeekRecord, dishes: Dish[]): string {
  const n = (cats: Category[]) =>
    weekGrid(week, dishes)
      .flat()
      .filter((c) => c.kind === 'plato' && cats.includes(c.category)).length
  return `Pescado ${n(['pescado'])} · Legumbre ${n(['legumbre'])} · Carne y ave ${n(['carne', 'ave', 'embutido'])} · Huevo ${n(['huevo'])}`
}

/** Semana donde «Proponer» mete el plato: la actual, o la siguiente si a la actual le quedan menos de 3 días. */
export function proposalWeek(today: string, currentMonday: string): string {
  const daysLeft = 7 - weekdayIndex(today) // contando hoy
  return daysLeft < 3 ? addDays(currentMonday, 7) : currentMonday
}

/** Huecos donde se puede proponer `dish`: planificados, sin bloquear, desde hoy y que encajen en la toma. */
export function proposalSlots(slots: Slot[], dish: Dish, today: string): Slot[] {
  return slots
    .filter(
      (s) =>
        s.status === 'planificado' &&
        !s.locked &&
        s.date >= today &&
        (dish.slot_fit === 'ambas' || dish.slot_fit === s.meal),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || (a.meal === 'comida' ? -1 : 1))
}

/**
 * «Repetir»: copia los huecos de `source` a la semana `targetStart` (mismo día de la semana y toma).
 * Los platos copiados quedan bloqueados. Los días anteriores a `today` no se tocan: conservan lo que tenga
 * la semana destino, o quedan libres si es nueva.
 */
export function copyWeek(
  source: WeekRecord,
  targetStart: string,
  target: Slot[] | null,
  defaults: DefaultSlot[],
  today: string,
): Slot[] {
  const base = target?.length ? target : newWeekSlots(targetStart, defaults, today)
  const from = new Map(source.slots.map((s) => [`${weekdayIndex(s.date)}|${s.meal}`, s]))
  return base.map((t) => {
    if (t.date < today) return t
    const s = from.get(`${weekdayIndex(t.date)}|${t.meal}`)
    if (!s) return t
    const dish = s.status === 'planificado' ? s.dishId : null
    return {
      ...t,
      status: s.status,
      dishId: dish,
      sideDishId: dish ? (s.sideDishId ?? null) : null,
      locked: Boolean(dish),
    }
  })
}

/** Cuántos huecos con plato de `target` cambiarían al repetir (para pedir confirmación). */
export function overwritten(target: Slot[], copied: Slot[]): number {
  const next = new Map(copied.map((s) => [slotKey(s), s]))
  return target.filter((t) => {
    const n = next.get(slotKey(t))
    return t.status === 'planificado' && t.dishId && n && (n.dishId !== t.dishId || n.status !== t.status)
  }).length
}
