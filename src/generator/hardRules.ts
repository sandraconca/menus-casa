// Reglas duras D1–D4 (docs/especificacion.md, sección 4, paso 2a).
import { dateFromDay } from './dates'
import type { Ctx, Placed } from './context'
import type { GenDish, HardCode, Meal } from './types'

/** Niveles de relajación cuando un hueco se queda sin candidatos: primero D2, luego también D3. */
export const RELAXATION: ReadonlySet<HardCode>[] = [new Set(), new Set(['D2']), new Set(['D2', 'D3'])]

const norm = (s: string) => s.trim().toLowerCase()

/**
 * Reglas duras que incumpliría `dish` en el hueco (day, meal), mirando el resto de la semana (`others`)
 * y el historial. `skip` = reglas relajadas.
 */
export function hardViolations(
  dish: GenDish,
  day: number,
  meal: Meal,
  others: Placed[],
  ctx: Ctx,
  skip: ReadonlySet<HardCode> = RELAXATION[0],
): { code: HardCode; message: string }[] {
  const out: { code: HardCode; message: string }[] = []

  // D1: encaja en la toma
  if (dish.slot_fit !== 'ambas' && dish.slot_fit !== meal) {
    out.push({ code: 'D1', message: `«${dish.name}» no es para ${meal === 'comida' ? 'comer' : 'cenar'}` })
  }

  // D2: no repetir plato en la semana ni en los últimos N días
  if (ctx.noRepeatDays !== null && !skip.has('D2')) {
    const days = ctx.noRepeatDays
    const inWeek = others.find((o) => o.dish.id === dish.id)
    const recent = ctx.history.find((h) => h.dish.id === dish.id && Math.abs(day - h.day) < days)
    if (inWeek) out.push({ code: 'D2', message: `«${dish.name}» se repite esta semana` })
    else if (recent) {
      out.push({ code: 'D2', message: `«${dish.name}» está también el ${dateFromDay(recent.day).slice(8, 10)}/${dateFromDay(recent.day).slice(5, 7)} (hay que separarlos ${days} días)` })
    }
  }

  // D3: ingrediente principal no repetido el mismo día ni en días seguidos
  if (ctx.noConsecutiveMain && !skip.has('D3')) {
    const main = norm(dish.main_ingredient)
    const clash = [...others, ...ctx.history].find(
      (o) => norm(o.dish.main_ingredient) === main && Math.abs(o.day - day) <= 1 && !(o.day === day && o.meal === meal),
    )
    if (clash) {
      const when = clash.day === day ? 'el mismo día' : 'en días seguidos'
      out.push({ code: 'D3', message: `${dish.main_ingredient} se repite ${when} («${clash.dish.name}»)` })
    }
  }

  // D4: plato activo
  if (!dish.active) out.push({ code: 'D4', message: `«${dish.name}» está desactivado` })

  return out
}

/** Candidatos válidos para un hueco, relajando D2 y luego D3 si no hay ninguno. */
export function candidatesFor(
  day: number,
  meal: Meal,
  others: Placed[],
  ctx: Ctx,
  exclude: ReadonlySet<string> = new Set(),
): { dishes: GenDish[]; relaxed: ReadonlySet<HardCode> } {
  for (const skip of RELAXATION) {
    const dishes = ctx.active.filter(
      (d) => !exclude.has(d.id) && hardViolations(d, day, meal, others, ctx, skip).length === 0,
    )
    if (dishes.length) return { dishes, relaxed: skip }
  }
  return { dishes: [], relaxed: RELAXATION[RELAXATION.length - 1] }
}
