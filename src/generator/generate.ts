// generateWeek: rellena los huecos planificados sin bloquear (docs/especificacion.md, sección 4).
import { ATTEMPTS, TEMPERATURE, TOP_K } from './config'
import { buildContext, placedOf, sortSlots, type Ctx, type Placed } from './context'
import { dayNumber, slotKey } from './dates'
import { candidatesFor } from './hardRules'
import { attemptSeed, mulberry32, weightedPick } from './random'
import { scoreSlots } from './score'
import { addVegSides } from './sides'
import { contribution } from './softRules'
import type { GenDish, Meal, Slot, SlotWarning, WeekInput, WeekScore } from './types'

export type GenerateOptions = {
  attempts?: number
  temperature?: number
  topK?: number
}

export type GenerateResult = {
  slots: Slot[]
  /** Semilla del intento ganador: generateWeek(input, seed, { attempts: 1 }) da la misma semana. */
  seed: number
  score: WeekScore
  /** Huecos sin candidatos o rellenos relajando reglas duras. */
  warnings: SlotWarning[]
}

/** Puntuación incremental de un candidato (Σ peso × aporte). */
export function incrementalScore(dish: GenDish, day: number, meal: Meal, filled: Placed[], ctx: Ctx): number {
  let total = 0
  for (const rule of ctx.softRules) total += rule.weight * contribution(rule, dish, day, meal, filled, ctx)
  return total
}

const RELAX_TEXT = (codes: ReadonlySet<string>) =>
  codes.has('D3')
    ? 'No había platos que cumplieran todas las reglas: se ha permitido repetir plato y pasar el límite de un ingrediente.'
    : 'No había platos sin repetir en los últimos días: se ha permitido repetir plato.'

function runAttempt(base: Slot[], ctx: Ctx, seed: number, temperature: number, topK: number) {
  const rng = mulberry32(seed)
  const slots = base.map((s) => (s.status === 'planificado' && !s.locked ? { ...s, dishId: null, sideDishId: null } : { ...s }))
  const placed = placedOf(slots, ctx) // los bloqueados
  const warnings: SlotWarning[] = []

  slots.forEach((slot, index) => {
    if (slot.status !== 'planificado' || slot.locked) return
    const day = dayNumber(slot.date)
    const { dishes, relaxed } = candidatesFor(day, slot.meal, placed, ctx)
    if (!dishes.length) {
      warnings.push({ slotKey: slotKey(slot), code: 'vacio', message: 'No hay ningún plato activo para esta toma.' })
      return
    }
    if (relaxed.size) warnings.push({ slotKey: slotKey(slot), code: 'relajado', message: RELAX_TEXT(relaxed) })
    const ranked = dishes
      .map((dish) => ({ item: dish, score: incrementalScore(dish, day, slot.meal, placed, ctx) }))
      .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'es'))
      .slice(0, topK)
    const dish = weightedPick(ranked, temperature, rng)
    slot.dishId = dish.id
    placed.push({ index, day, meal: slot.meal, dish })
  })

  const withSides = addVegSides(slots, ctx)
  return { slots: withSides, warnings, score: scoreSlots(withSides, ctx) }
}

/** Genera la semana: `attempts` intentos y devuelve el de mejor nota. */
export function generateWeek(input: WeekInput, seed: number, options: GenerateOptions = {}): GenerateResult {
  const { attempts = ATTEMPTS, temperature = TEMPERATURE, topK = TOP_K } = options
  const ctx = buildContext(input)
  const base = sortSlots(input.slots)
  let best: GenerateResult | null = null
  for (let i = 0; i < Math.max(1, attempts); i++) {
    const s = attemptSeed(seed, i)
    const r = runAttempt(base, ctx, s, temperature, topK)
    if (!best || r.score.total > best.score.total) best = { ...r, seed: s }
  }
  return best!
}
