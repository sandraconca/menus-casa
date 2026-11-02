// Datos precalculados que usan las reglas.
import { dayNumber } from './dates'
import type { GenDish, Meal, Rule, Slot, WeekInput } from './types'

/** Un plato colocado en un hueco (de la semana o del historial). */
export type Placed = { index: number; day: number; meal: Meal; dish: GenDish }

export type Ctx = {
  dishes: Map<string, GenDish>
  /** Candidatos posibles: platos activos (D4). */
  active: GenDish[]
  softRules: Rule[]
  /** null si la regla no_repeat_dish está desactivada. */
  noRepeatDays: number | null
  noConsecutiveMain: boolean
  /** Historial como platos colocados (index = -1). */
  history: Placed[]
  /** Último día en que se comió cada plato según el historial. */
  lastEaten: Map<string, number>
}

export function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

export function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

export function numList(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
}

export function buildContext(input: Omit<WeekInput, 'slots'>): Ctx {
  const dishes = new Map(input.dishes.map((d) => [d.id, d]))
  const active = input.rules.filter((r) => r.active)
  const noRepeat = active.find((r) => r.code === 'no_repeat_dish')
  const history: Placed[] = []
  const lastEaten = new Map<string, number>()
  for (const h of input.history) {
    const dish = dishes.get(h.dishId)
    if (!dish) continue
    const day = dayNumber(h.date)
    history.push({ index: -1, day, meal: h.meal, dish })
    lastEaten.set(dish.id, Math.max(lastEaten.get(dish.id) ?? -Infinity, day))
  }
  return {
    dishes,
    active: input.dishes.filter((d) => d.active),
    softRules: active.filter((r) => r.kind === 'blanda'),
    noRepeatDays: noRepeat ? num(noRepeat.params.days, 10) : null,
    noConsecutiveMain: active.some((r) => r.code === 'no_consecutive_main'),
    history,
    lastEaten,
  }
}

/** Huecos ordenados: lunes comida, lunes cena, martes comida… */
export function sortSlots(slots: Slot[]): Slot[] {
  return [...slots].sort((a, b) => a.date.localeCompare(b.date) || (a.meal === b.meal ? 0 : a.meal === 'comida' ? -1 : 1))
}

/** Platos colocados en la semana (huecos planificados con plato conocido), en orden. */
export function placedOf(slots: Slot[], ctx: Ctx): Placed[] {
  const out: Placed[] = []
  slots.forEach((s, index) => {
    const dish = s.status === 'planificado' && s.dishId ? ctx.dishes.get(s.dishId) : undefined
    if (dish) out.push({ index, day: dayNumber(s.date), meal: s.meal, dish })
  })
  return out
}
