import { describe, expect, it } from 'vitest'
import { buildContext, type Placed } from './context'
import { dayNumber } from './dates'
import { candidatesFor, hardViolations } from './hardRules'
import { defaultRules, dish } from './testData'
import type { GenDish, HistoryEntry, Meal } from './types'

const at = (d: GenDish, date: string, meal: Meal): Placed => ({ index: 0, day: dayNumber(date), meal, dish: d })
const ctxOf = (dishes: GenDish[], history: HistoryEntry[] = [], rules = defaultRules()) =>
  buildContext({ dishes, rules, history })
const codes = (v: { code: string }[]) => v.map((x) => x.code)

describe('D1 · encaja en la toma', () => {
  it('un plato de cena no vale para comida; uno de "ambas" vale para las dos', () => {
    const cena = dish('cena', { slot_fit: 'cena' })
    const ambas = dish('ambas', { slot_fit: 'ambas' })
    const ctx = ctxOf([cena, ambas])
    const mon = dayNumber('2026-11-02')
    expect(codes(hardViolations(cena, mon, 'comida', [], ctx))).toEqual(['D1'])
    expect(hardViolations(cena, mon, 'cena', [], ctx)).toEqual([])
    expect(hardViolations(ambas, mon, 'comida', [], ctx)).toEqual([])
  })
})

describe('D2 · no repetir plato en 10 días', () => {
  const a = dish('a')
  const thu = dayNumber('2026-11-05')

  it('no se repite dentro de la misma semana', () => {
    const ctx = ctxOf([a])
    expect(codes(hardViolations(a, thu, 'cena', [at(a, '2026-11-02', 'comida')], ctx))).toEqual(['D2'])
  })

  it('mira el historial: hace 5 días no, hace 10 días sí', () => {
    const recent = ctxOf([a], [{ date: '2026-10-31', meal: 'cena', dishId: 'a' }])
    expect(codes(hardViolations(a, thu, 'comida', [], recent))).toEqual(['D2'])
    const old = ctxOf([a], [{ date: '2026-10-26', meal: 'cena', dishId: 'a' }])
    expect(hardViolations(a, thu, 'comida', [], old)).toEqual([])
  })

  it('usa los días del parámetro y se puede desactivar', () => {
    const rules = defaultRules().map((r) => (r.code === 'no_repeat_dish' ? { ...r, params: { days: 3 } } : r))
    const history = [{ date: '2026-10-31', meal: 'cena' as const, dishId: 'a' }]
    expect(hardViolations(a, thu, 'comida', [], ctxOf([a], history, rules))).toEqual([])
    const off = defaultRules().map((r) => (r.code === 'no_repeat_dish' ? { ...r, active: false } : r))
    expect(hardViolations(a, thu, 'cena', [at(a, '2026-11-02', 'comida')], ctxOf([a], [], off))).toEqual([])
  })
})

describe('D3 · ingrediente principal no repetido el mismo día ni días seguidos', () => {
  const p1 = dish('p1', { main_ingredient: 'pollo' })
  const p2 = dish('p2', { main_ingredient: 'Pollo' })
  const ctx = ctxOf([p1, p2])
  const tue = dayNumber('2026-11-03')

  it('mismo día o día anterior/siguiente: no', () => {
    expect(codes(hardViolations(p2, tue, 'cena', [at(p1, '2026-11-03', 'comida')], ctx))).toEqual(['D3'])
    expect(codes(hardViolations(p2, tue, 'comida', [at(p1, '2026-11-02', 'cena')], ctx))).toEqual(['D3'])
    expect(codes(hardViolations(p2, tue, 'comida', [at(p1, '2026-11-04', 'comida')], ctx))).toEqual(['D3'])
  })

  it('con un día en medio: sí', () => {
    expect(hardViolations(p2, tue, 'comida', [at(p1, '2026-11-05', 'comida')], ctx)).toEqual([])
  })

  it('mira el domingo anterior en el historial', () => {
    const withSunday = ctxOf([p1, p2], [{ date: '2026-11-01', meal: 'cena', dishId: 'p1' }])
    expect(codes(hardViolations(p2, dayNumber('2026-11-02'), 'comida', [], withSunday))).toEqual(['D3'])
  })
})

describe('D4 · plato activo', () => {
  it('un plato desactivado incumple D4 y nunca es candidato', () => {
    const off = dish('off', { active: false })
    const ctx = ctxOf([off, dish('on')])
    expect(codes(hardViolations(off, dayNumber('2026-11-02'), 'comida', [], ctx))).toEqual(['D4'])
    expect(candidatesFor(dayNumber('2026-11-02'), 'comida', [], ctx).dishes.map((d) => d.id)).toEqual(['on'])
  })
})

describe('relajación', () => {
  it('sin candidatos, relaja primero D2 y luego D3', () => {
    const a = dish('a', { main_ingredient: 'pollo' })
    const mon = dayNumber('2026-11-02')
    const onlyD2 = ctxOf([a], [{ date: '2026-10-30', meal: 'cena', dishId: 'a' }])
    const r1 = candidatesFor(mon, 'comida', [], onlyD2)
    expect(r1.dishes.map((d) => d.id)).toEqual(['a'])
    expect([...r1.relaxed]).toEqual(['D2'])

    const both = ctxOf([a], [{ date: '2026-11-01', meal: 'cena', dishId: 'a' }])
    const r2 = candidatesFor(mon, 'comida', [], both)
    expect(r2.dishes.map((d) => d.id)).toEqual(['a'])
    expect([...r2.relaxed]).toEqual(['D2', 'D3'])
  })

  it('nunca relaja D1 ni D4', () => {
    const ctx = ctxOf([dish('cena', { slot_fit: 'cena' }), dish('off', { active: false })])
    expect(candidatesFor(dayNumber('2026-11-02'), 'comida', [], ctx).dishes).toEqual([])
  })
})
