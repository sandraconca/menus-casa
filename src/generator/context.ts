// Datos precalculados que usan las reglas.
import { dayNumber } from './dates'
import type { GenDish, Meal, Rule, Slot, WeekInput } from './types'

/** Un plato colocado en un hueco (de la semana o del historial). */
export type Placed = { index: number; day: number; meal: Meal; dish: GenDish; side?: GenDish }

/** Límite semanal por ingrediente principal (max_main_per_week). null = sin límite. */
export type MainLimit = { fallback: number | null; limits: Map<string, number | null> }

export type Ctx = {
  dishes: Map<string, GenDish>
  /** Candidatos para un hueco: platos activos (D4) que no son acompañamientos. */
  active: GenDish[]
  /** Acompañamientos activos. */
  sides: GenDish[]
  softRules: Rule[]
  /** null si la regla no_repeat_dish está desactivada. */
  noRepeatDays: number | null
  /** null si la regla max_main_per_week está desactivada. */
  mainLimit: MainLimit | null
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

/** Ingrediente para comparar: minúsculas, sin tildes ni espacios sobrantes. */
export function mainKey(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function mainLimitOf(rule: Rule | undefined): MainLimit | null {
  if (!rule) return null
  const p = rule.params
  const limit = (v: unknown) => (v === null ? null : num(v, 1))
  const raw = p.limits && typeof p.limits === 'object' ? (p.limits as Record<string, unknown>) : {}
  return {
    fallback: 'default' in p ? limit(p.default) : 1,
    limits: new Map(Object.entries(raw).map(([k, v]) => [mainKey(k), limit(v)])),
  }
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
    // Los postres (0020) solo están en el recetario: nunca entran en el menú.
    active: input.dishes.filter((d) => d.active && d.role === 'plato'),
    sides: input.dishes.filter((d) => d.active && d.role === 'acompanamiento'),
    softRules: active.filter((r) => r.kind === 'blanda'),
    noRepeatDays: noRepeat ? num(noRepeat.params.days, 10) : null,
    mainLimit: mainLimitOf(active.find((r) => r.code === 'max_main_per_week')),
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
    if (!dish) return
    const side = s.sideDishId ? ctx.dishes.get(s.sideDishId) : undefined
    out.push({ index, day: dayNumber(s.date), meal: s.meal, dish, ...(side ? { side } : {}) })
  })
  return out
}
