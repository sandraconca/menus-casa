// scoreWeek: nota de una semana y desglose por regla (panel de Equilibrio).
// Se recorre siempre en orden cronológico, así la nota no depende de cómo se construyó la semana.
import { CARB_LABEL, type Carb } from '../lib/catalog'
import { buildContext, placedOf, sortSlots, type Ctx, type Placed } from './context'
import { slotKey } from './dates'
import { hardViolations } from './hardRules'
import { contribution, summarize } from './softRules'
import type { RuleScore, Slot, SlotWarning, WeekInput, WeekScore } from './types'

export const carbLabel = (c: string) => (CARB_LABEL[c as Carb] ?? c).toLowerCase()

export function scoreWeek(input: WeekInput): WeekScore {
  const ctx = buildContext(input)
  return scoreSlots(sortSlots(input.slots), ctx)
}

/** Igual que scoreWeek con el contexto ya calculado (`slots` deben ir ordenados). */
export function scoreSlots(slots: Slot[], ctx: Ctx): WeekScore {
  const placed = placedOf(slots, ctx)
  const rules: RuleScore[] = ctx.softRules.map((rule, i) => {
    let incremental = 0
    placed.forEach((p, j) => {
      incremental += contribution(rule, p.dish, p.day, p.meal, placed.slice(0, j), ctx, p.side)
    })
    const s = summarize(rule, placed, ctx, carbLabel)
    return {
      key: rule.id ?? String(i),
      code: rule.code,
      label: rule.label,
      weight: rule.weight,
      points: rule.weight * (incremental - s.penalty),
      value: s.value,
      target: s.target,
      status: s.status,
      ...(s.detail ? { detail: s.detail } : {}),
    }
  })
  return {
    total: rules.reduce((sum, r) => sum + r.points, 0),
    rules,
    warnings: hardWarnings(slots, placed, ctx),
  }
}

/** Reglas duras incumplidas por los platos ya puestos (mirando toda la semana y el historial). */
function hardWarnings(slots: Slot[], placed: Placed[], ctx: Ctx): SlotWarning[] {
  const out: SlotWarning[] = []
  for (const p of placed) {
    const others = placed.filter((o) => o !== p)
    for (const v of hardViolations(p.dish, p.day, p.meal, others, ctx)) {
      out.push({ slotKey: slotKey(slots[p.index]), code: v.code, message: v.message })
    }
  }
  return out
}
