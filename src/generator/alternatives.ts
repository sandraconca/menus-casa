// suggestAlternatives: los mejores platos para un hueco, con el resto de la semana fijo.
import { buildContext, num, placedOf, sortSlots, type Ctx } from './context'
import { dayNumber, slotKey } from './dates'
import { candidatesFor } from './hardRules'
import { carbLabel, scoreSlots } from './score'
import { recency } from './softRules'
import type { GenDish, Rule, RuleScore, Slot, WeekInput, WeekScore } from './types'

export type Alternative = {
  dishId: string
  /** Nota total de la semana con este plato en el hueco. */
  total: number
  /** Cuánto cambia la nota respecto a dejar el hueco vacío. */
  delta: number
  /** Motivos en texto, del que más pesa al que menos. */
  reasons: string[]
  /** true si para encontrar candidatos hubo que relajar reglas duras. */
  relaxed: boolean
}

export type AlternativesOptions = {
  limit?: number
  /** Platos que no se deben proponer (p. ej. ya descartados en esta sesión). El actual se excluye siempre. */
  exclude?: string[]
}

export function suggestAlternatives(input: WeekInput, key: string, options: AlternativesOptions = {}): Alternative[] {
  const { limit = 5, exclude = [] } = options
  const ctx = buildContext(input)
  const slots = sortSlots(input.slots)
  const index = slots.findIndex((s) => slotKey(s) === key)
  const target = slots[index]
  if (!target || target.status !== 'planificado') return []

  const withDish = (dishId: string | null): Slot[] => slots.map((s, i) => (i === index ? { ...s, dishId } : s))
  const base = scoreSlots(withDish(null), ctx)
  const others = placedOf(withDish(null), ctx)
  const skip = new Set([...exclude, ...(target.dishId ? [target.dishId] : [])])
  const day = dayNumber(target.date)
  const { dishes, relaxed } = candidatesFor(day, target.meal, others, ctx, skip)

  return dishes
    .map((dish) => {
      const score = scoreSlots(withDish(dish.id), ctx)
      return {
        dish,
        alt: {
          dishId: dish.id,
          total: score.total,
          delta: score.total - base.total,
          reasons: reasons(base, score, dish, day, ctx),
          relaxed: relaxed.size > 0,
        },
      }
    })
    .sort((a, b) => b.alt.total - a.alt.total || a.dish.name.localeCompare(b.dish.name, 'es'))
    .slice(0, limit)
    .map((x) => x.alt)
}

/** Nombre del grupo a partir de la etiqueta: "Pescado azul mínimo" → "pescado azul". */
const groupName = (label: string) => label.replace(/\s+(mínimo|máximo)$/i, '').toLowerCase()

function reasons(base: WeekScore, next: WeekScore, dish: GenDish, day: number, ctx: Ctx): string[] {
  const out: { weight: number; text: string }[] = []
  next.rules.forEach((n, i) => {
    const b = base.rules[i]
    const diff = n.points - b.points
    if (Math.abs(diff) < 1e-9) return
    const text = reasonText(ctx.softRules[i], b, n, dish, day, ctx)
    if (text) out.push({ weight: Math.abs(diff), text })
  })
  return out.sort((a, b) => b.weight - a.weight).map((r) => r.text)
}

function reasonText(rule: Rule, b: RuleScore, n: RuleScore, dish: GenDish, day: number, ctx: Ctx): string | null {
  switch (rule.code) {
    case 'protein_min':
      return n.value > b.value ? `añade ${groupName(rule.label)}: ${b.value} → ${n.value}` : null
    case 'protein_max':
      return n.value > b.value ? `más ${groupName(rule.label)}: ${b.value} → ${n.value} (${n.target})` : null
    case 'carb_max_per_type':
      return n.points < b.points ? `demasiado ${carbLabel(dish.carb)} esta semana` : null
    case 'carb_same_day':
      return n.value > b.value ? `repite ${carbLabel(dish.carb)} hoy` : null
    case 'protein_same_day':
      return n.value > b.value ? 'misma proteína que la otra comida de hoy' : null
    case 'veg_daily':
      return n.value > b.value ? 'día sin verdura' : null
    case 'veg_dinner_bonus':
      return n.value > b.value ? 'cena con verdura protagonista' : null
    case 'heaviness_pair':
      return n.value > b.value ? 'comida y cena muy contundentes' : null
    case 'weekday_effort':
      return n.value > b.value ? 'elaborado para entre semana' : null
    case 'preference_bonus':
      return dish.preference === 3 ? 'vuestro favorito' : dish.preference === 2 ? 'os encanta' : null
    case 'recency_bonus': {
      const last = ctx.lastEaten.get(dish.id)
      if (last === undefined) return 'no lo habéis comido últimamente'
      return recency(dish, day, ctx, num(rule.params.weeks, 3)) >= 1
        ? 'hace tiempo que no lo coméis'
        : `lo comisteis hace ${day - last} días`
    }
    default:
      return null
  }
}
