// Reglas blandas (docs/especificacion.md, sección 4, pasos 2c y 3).
// contribution(): aporte de un plato al ponerlo en un hueco (sin multiplicar por el peso).
// summarize(): estado final de la semana para una regla (valor, objetivo, cumple/falta/se pasa, penalización).
import type { Ctx, Placed } from './context'
import { num, numList, strList } from './context'
import { isoWeekday } from './dates'
import type { Protein } from '../lib/catalog'
import type { GenDish, Meal, Rule, RuleStatus } from './types'

/**
 * Grupo de proteína para «Proteína distinta en comida y cena». Vegetal y ninguna no tienen grupo:
 * nunca cuentan como repetición.
 */
const PROTEIN_GROUP: Partial<Record<Protein, string>> = {
  pescado_blanco: 'pescado',
  pescado_azul: 'pescado',
  marisco: 'pescado',
  carne_roja: 'carne',
  carne_blanca: 'carne',
  procesada: 'carne',
  huevo: 'huevo',
  legumbre: 'legumbre',
  lacteo: 'lacteo',
}

export const sameProteinGroup = (a: GenDish, b: GenDish) => {
  const g = PROTEIN_GROUP[a.protein]
  return g !== undefined && g === PROTEIN_GROUP[b.protein]
}

type WithSide = { dish: GenDish; side?: GenDish }

/** Verdura de un hueco: la del plato o la de su acompañamiento, la mayor. */
export const vegOf = (p: WithSide) => Math.max(p.dish.veg_level, p.side?.veg_level ?? 0)

/** Contundencia de un hueco: la del plato más la de su acompañamiento. */
export const heavyOf = (p: WithSide) => p.dish.heaviness + (p.side?.heaviness ?? 0)

/** La otra toma del mismo día, si ya tiene plato. */
const otherMeal = (filled: Placed[], day: number, meal: Meal) => filled.find((f) => f.day === day && f.meal !== meal)

/** Semanas desde la última vez que se comió, entre 0 y 1 (1 = nunca o hace ≥ `weeks` semanas). */
export function recency(dish: GenDish, day: number, ctx: Ctx, weeks: number): number {
  const last = ctx.lastEaten.get(dish.id)
  if (last === undefined) return 1
  return Math.min((day - last) / 7 / weeks, 1)
}

/** Aporte de `dish` (con su acompañamiento `side`, si lo tiene) dados los huecos ya rellenos. */
export function contribution(
  rule: Rule,
  dish: GenDish,
  day: number,
  meal: Meal,
  filled: Placed[],
  ctx: Ctx,
  side?: GenDish,
): number {
  const p = rule.params
  const other = otherMeal(filled, day, meal)
  const self = { dish, side }
  switch (rule.code) {
    case 'protein_min': {
      const group = strList(p.protein)
      if (!group.includes(dish.protein)) return 0
      const n = filled.filter((f) => group.includes(f.dish.protein)).length
      return n < num(p.min, 0) ? 1 : 0
    }
    case 'protein_max': {
      const group = strList(p.protein)
      if (!group.includes(dish.protein)) return 0
      const n = filled.filter((f) => group.includes(f.dish.protein)).length + 1
      const max = num(p.max, Infinity)
      return n > max ? -(n - max) : 0
    }
    case 'carb_max_per_type': {
      if (strList(p.except).includes(dish.carb)) return 0
      const n = filled.filter((f) => f.dish.carb === dish.carb).length + 1
      const max = num(p.max, Infinity)
      return n > max ? -(n - max) : 0
    }
    case 'carb_same_day':
      // Dos platos sin hidrato el mismo día no "repiten" hidrato.
      return other && dish.carb !== 'ninguno' && other.dish.carb === dish.carb ? -1 : 0
    case 'protein_same_day':
      return other && sameProteinGroup(dish, other.dish) ? -1 : 0
    case 'veg_daily': {
      const min = num(p.min_level, 1)
      return other && vegOf(other) < min && vegOf(self) < min ? -1 : 0
    }
    case 'veg_dinner_bonus':
      return meal === 'cena' && dish.veg_level === 2 ? 0.5 : 0
    case 'heaviness_pair': {
      if (!other) return 0
      const sum = heavyOf(other) + heavyOf(self)
      const max = num(p.max_sum, 4)
      return sum > max ? -(sum - max) : 0
    }
    case 'recency_bonus':
      return recency(dish, day, ctx, num(p.weeks, 3))
    case 'preference_bonus':
      return (dish.preference - 1) / 2
    case 'weekday_effort':
      return dish.effort === p.avoid && numList(p.weekdays).includes(isoWeekday(day)) ? -1 : 0
    default:
      return 0
  }
}

export type Summary = {
  value: number
  target: string | null
  status: RuleStatus
  /** Incumplimiento final de la cuota (sin peso); solo protein_min/max y carb_max_per_type. */
  penalty: number
  detail?: string
}

/** Días con las dos tomas en casa, como pares [comida, cena]. */
function pairs(placed: Placed[]): [Placed, Placed][] {
  const out: [Placed, Placed][] = []
  for (const a of placed) {
    if (a.meal !== 'comida') continue
    const b = placed.find((p) => p.day === a.day && p.meal === 'cena')
    if (b) out.push([a, b])
  }
  return out
}

const over = (n: number): RuleStatus => (n > 0 ? 'se_pasa' : 'cumple')

export function summarize(rule: Rule, placed: Placed[], ctx: Ctx, carbLabel: (c: string) => string): Summary {
  const p = rule.params
  switch (rule.code) {
    case 'protein_min': {
      const group = strList(p.protein)
      const n = placed.filter((f) => group.includes(f.dish.protein)).length
      const min = num(p.min, 0)
      return { value: n, target: `≥ ${min}`, status: n >= min ? 'cumple' : 'falta', penalty: Math.max(0, min - n) }
    }
    case 'protein_max': {
      const group = strList(p.protein)
      const n = placed.filter((f) => group.includes(f.dish.protein)).length
      const max = num(p.max, Infinity)
      return { value: n, target: `≤ ${max}`, status: n <= max ? 'cumple' : 'se_pasa', penalty: Math.max(0, n - max) }
    }
    case 'carb_max_per_type': {
      const except = strList(p.except)
      const max = num(p.max, Infinity)
      const counts = new Map<string, number>()
      for (const f of placed) if (!except.includes(f.dish.carb)) counts.set(f.dish.carb, (counts.get(f.dish.carb) ?? 0) + 1)
      const excess = [...counts].filter(([, n]) => n > max)
      return {
        value: Math.max(0, ...counts.values()),
        target: `≤ ${max} de cada`,
        status: excess.length ? 'se_pasa' : 'cumple',
        penalty: excess.reduce((s, [, n]) => s + (n - max), 0),
        detail: excess.length ? excess.map(([c, n]) => `${carbLabel(c)} ×${n}`).join(', ') : undefined,
      }
    }
    case 'carb_same_day': {
      const n = pairs(placed).filter(([a, b]) => a.dish.carb !== 'ninguno' && a.dish.carb === b.dish.carb).length
      return { value: n, target: '0 días', status: over(n), penalty: 0 }
    }
    case 'protein_same_day': {
      const n = pairs(placed).filter(([a, b]) => sameProteinGroup(a.dish, b.dish)).length
      return { value: n, target: '0 días', status: over(n), penalty: 0 }
    }
    case 'veg_daily': {
      const min = num(p.min_level, 1)
      const n = pairs(placed).filter(([a, b]) => vegOf(a) < min && vegOf(b) < min).length
      return { value: n, target: '0 días sin verdura', status: n > 0 ? 'falta' : 'cumple', penalty: 0 }
    }
    case 'heaviness_pair': {
      const max = num(p.max_sum, 4)
      const n = pairs(placed).filter(([a, b]) => heavyOf(a) + heavyOf(b) > max).length
      return { value: n, target: '0 días', status: over(n), penalty: 0 }
    }
    case 'weekday_effort': {
      const days = numList(p.weekdays)
      const n = placed.filter((f) => f.dish.effort === p.avoid && days.includes(isoWeekday(f.day))).length
      return { value: n, target: '0', status: over(n), penalty: 0 }
    }
    case 'veg_dinner_bonus':
      return { value: placed.filter((f) => f.meal === 'cena' && f.dish.veg_level === 2).length, target: null, status: 'cumple', penalty: 0 }
    case 'recency_bonus': {
      const weeks = num(p.weeks, 3)
      const n = placed.filter((f) => recency(f.dish, f.day, ctx, weeks) >= 1).length
      return { value: n, target: null, status: 'cumple', penalty: 0 }
    }
    case 'preference_bonus':
      return { value: placed.filter((f) => f.dish.preference >= 2).length, target: null, status: 'cumple', penalty: 0 }
    default:
      return { value: 0, target: null, status: 'cumple', penalty: 0 }
  }
}
