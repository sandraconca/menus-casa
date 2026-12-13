import { describe, expect, it } from 'vitest'
import { buildContext } from './context'
import { dayNumber, emptyWeek, slotKey } from './dates'
import { candidatesFor } from './hardRules'
import { generateWeek, suggestAlternatives } from './index'
import { csvDishes, defaultRules, dish } from './testData'

const WEEK = '2026-11-02'

describe('postres', () => {
  it('nunca entran en el menú: ni candidatos, ni semana generada, ni sugerencias', () => {
    const galletas = dish('galletas', { role: 'postre', preference: 3 })
    const dishes = [...csvDishes(), galletas]
    const ctx = buildContext({ dishes, rules: defaultRules(), history: [] })
    expect(ctx.active.map((d) => d.id)).not.toContain('galletas')
    expect(ctx.sides.map((d) => d.id)).not.toContain('galletas')
    expect(candidatesFor(dayNumber(WEEK), 'comida', [], ctx).dishes.map((d) => d.id)).not.toContain('galletas')

    for (let seed = 1; seed <= 10; seed++) {
      const input = { dishes, rules: defaultRules(), history: [], slots: emptyWeek(WEEK) }
      const { slots } = generateWeek(input, seed, { attempts: 20 })
      expect(slots.map((s) => s.dishId)).not.toContain('galletas')
      expect(slots.map((s) => s.sideDishId)).not.toContain('galletas')
      const alts = suggestAlternatives({ ...input, slots }, slotKey(slots[0]))
      expect(alts.map((a) => a.dishId)).not.toContain('galletas')
    }
  })

  it('no cambian la semana generada', () => {
    const base = { rules: defaultRules(), history: [], slots: emptyWeek(WEEK) }
    const without = generateWeek({ ...base, dishes: csvDishes() }, 7, { attempts: 20 })
    const withDessert = generateWeek({ ...base, dishes: [...csvDishes(), dish('flan', { role: 'postre' })] }, 7, { attempts: 20 })
    expect(withDessert.slots).toEqual(without.slots)
  })
})
