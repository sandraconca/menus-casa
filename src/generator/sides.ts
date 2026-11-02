// Acompañamientos: tras rellenar la semana, se añade uno de verdura a los días que se quedan sin verdura,
// siempre que no rompa «Comida y cena complementarias» (heaviness_pair).
import { num, placedOf, type Ctx } from './context'
import { heavyOf, vegOf } from './softRules'
import type { Slot } from './types'

/** `slots` ordenados. Solo toca huecos sin bloquear y sin acompañamiento; primero prueba la cena. */
export function addVegSides(slots: Slot[], ctx: Ctx): Slot[] {
  const veg = ctx.softRules.find((r) => r.code === 'veg_daily')
  if (!veg || !ctx.sides.length) return slots
  const min = num(veg.params.min_level, 1)
  const heavy = ctx.softRules.find((r) => r.code === 'heaviness_pair')
  const maxSum = heavy ? num(heavy.params.max_sum, 4) : Infinity

  const out = slots.map((s) => ({ ...s }))
  const placed = placedOf(out, ctx)
  const used = new Set(out.map((s) => s.sideDishId).filter(Boolean))

  for (const lunch of placed) {
    if (lunch.meal !== 'comida') continue
    const dinner = placed.find((p) => p.day === lunch.day && p.meal === 'cena')
    if (!dinner || vegOf(lunch) >= min || vegOf(dinner) >= min) continue

    for (const [target, other] of [[dinner, lunch], [lunch, dinner]] as const) {
      const slot = out[target.index]
      if (slot.locked || slot.sideDishId) continue
      const side = ctx.sides
        .filter(
          (s) =>
            s.veg_level >= min &&
            (s.slot_fit === 'ambas' || s.slot_fit === target.meal) &&
            heavyOf(other) + target.dish.heaviness + s.heaviness <= maxSum,
        )
        // Primero los que aún no salen esta semana, luego los más ligeros.
        .sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)) || a.heaviness - b.heaviness || a.name.localeCompare(b.name, 'es'))[0]
      if (side) {
        slot.sideDishId = side.id
        used.add(side.id)
        break
      }
    }
  }
  return out
}
