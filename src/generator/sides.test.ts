import { describe, expect, it } from 'vitest'
import { buildContext } from './context'
import { dayNumber, emptyWeek, slotKey } from './dates'
import { candidatesFor } from './hardRules'
import { generateWeek, scoreWeek, suggestAlternatives } from './index'
import { addVegSides } from './sides'
import { csvDishes, defaultRules, dish } from './testData'
import type { Slot } from './types'

const WEEK = '2026-11-02'
const tempura = dish('tempura', { slot_fit: 'cena', veg_level: 2, heaviness: 2, role: 'acompanamiento' })
const ensalada = dish('ensalada', { veg_level: 2, heaviness: 1, role: 'acompanamiento' })

/** Lunes con comida y cena; el resto de la semana fuera. */
function monday(lunch: string, dinner: string, over: Partial<Slot> = {}): Slot[] {
  return emptyWeek(WEEK).map((s, i) =>
    i === 0 ? { ...s, dishId: lunch } : i === 1 ? { ...s, dishId: dinner, ...over } : { ...s, status: 'fuera' as const },
  )
}

describe('acompañamientos', () => {
  it('nunca ocupan un hueco solos: ni candidatos, ni sugerencias, ni en la semana generada', () => {
    const dishes = csvDishes()
    const side = dishes.find((d) => d.name === 'Verduritas en tempura')!
    expect(side.role).toBe('acompanamiento')
    const ctx = buildContext({ dishes, rules: defaultRules(), history: [] })
    expect(candidatesFor(dayNumber(WEEK), 'cena', [], ctx).dishes.map((d) => d.id)).not.toContain(side.id)

    for (let seed = 1; seed <= 10; seed++) {
      const input = { dishes, rules: defaultRules(), history: [], slots: emptyWeek(WEEK) }
      const { slots } = generateWeek(input, seed, { attempts: 20 })
      expect(slots.map((s) => s.dishId)).not.toContain(side.id)
      const alts = suggestAlternatives({ ...input, slots }, slotKey(slots[1]))
      expect(alts.map((a) => a.dishId)).not.toContain(side.id)
    }
  })

  it('su verdura cuenta para «Verdura todos los días» y su contundencia para «Comida y cena complementarias»', () => {
    const lunch = dish('lunch', { veg_level: 0, heaviness: 1 })
    const dinner = dish('dinner', { veg_level: 0, heaviness: 1, main_ingredient: 'otro' })
    const input = (over: Partial<Slot>) => ({
      dishes: [lunch, dinner, tempura],
      rules: defaultRules(),
      history: [],
      slots: monday('lunch', 'dinner', over),
    })
    const rule = (code: string, over: Partial<Slot>) => scoreWeek(input(over)).rules.find((r) => r.code === code)!

    expect(rule('veg_daily', {}).status).toBe('falta')
    expect(rule('veg_daily', { sideDishId: 'tempura' }).status).toBe('cumple')
    expect(rule('heaviness_pair', {}).status).toBe('cumple') // 1 + 1
    const heavyLunch = { ...lunch, heaviness: 2 }
    const withHeavy = { ...input({ sideDishId: 'tempura' }), dishes: [heavyLunch, dinner, tempura] }
    expect(scoreWeek(withHeavy).rules.find((r) => r.code === 'heaviness_pair')!.status).toBe('se_pasa') // 2 + 1 + 2
  })
})

describe('addVegSides', () => {
  const run = (slots: Slot[], dishes = [dish('lunch', { veg_level: 0, heaviness: 1 }), dish('dinner', { veg_level: 0, heaviness: 1 }), tempura]) =>
    addVegSides(slots, buildContext({ dishes, rules: defaultRules(), history: [] }))

  it('añade un acompañamiento de verdura a la cena de un día sin verdura', () => {
    expect(run(monday('lunch', 'dinner'))[1].sideDishId).toBe('tempura')
  })

  it('no lo añade si rompe «Comida y cena complementarias»; elige uno que quepa', () => {
    const heavy = [dish('lunch', { veg_level: 0, heaviness: 2 }), dish('dinner', { veg_level: 0, heaviness: 1 }), tempura]
    expect(run(monday('lunch', 'dinner'), heavy).every((s) => !s.sideDishId)).toBe(true)
    const withSalad = [...heavy.slice(0, 2), { ...ensalada, heaviness: 1 }]
    const out = run(monday('lunch', 'dinner'), withSalad)
    expect(out[1].sideDishId).toBe('ensalada') // 2 + 1 + 1 = 4
  })

  it('ni en días que ya tienen verdura, ni en huecos bloqueados', () => {
    const veggie = [dish('lunch', { veg_level: 1, heaviness: 1 }), dish('dinner', { veg_level: 0, heaviness: 1 }), tempura]
    expect(run(monday('lunch', 'dinner'), veggie)[1].sideDishId).toBeUndefined()
    expect(run(monday('lunch', 'dinner', { locked: true }))[1].sideDishId).toBeUndefined()
  })

  it('al generar, los días sin verdura reciben acompañamiento si cabe', () => {
    const dishes = [
      dish('l1', { veg_level: 0, heaviness: 1, slot_fit: 'comida' }),
      dish('d1', { veg_level: 0, heaviness: 1, slot_fit: 'cena' }),
      tempura,
    ]
    const slots = monday('l1', 'd1').map((s, i) => (i < 2 ? { ...s, dishId: null } : s))
    const res = generateWeek({ dishes, rules: defaultRules(), history: [], slots }, 1, { attempts: 1 })
    expect(res.slots[1]).toMatchObject({ dishId: 'd1', sideDishId: 'tempura' })
    expect(res.score.rules.find((r) => r.code === 'veg_daily')!.status).toBe('cumple')
  })
})
