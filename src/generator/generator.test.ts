import { describe, expect, it } from 'vitest'
import { dateFromDay, dayNumber, emptyWeek, slotKey } from './dates'
import { generateWeek, scoreWeek, suggestAlternatives } from './index'
import { csvDishes, defaultRules, dish } from './testData'
import type { HistoryEntry, Slot, WeekInput } from './types'

const WEEK = '2026-11-02'
const base = (over: Partial<WeekInput> = {}): WeekInput => ({
  dishes: csvDishes(),
  rules: defaultRules(),
  history: [],
  slots: emptyWeek(WEEK),
  ...over,
})
const ids = (slots: Slot[]) => slots.map((s) => s.dishId)

describe('scoreWeek', () => {
  it('penaliza las cuotas incumplidas al final de la semana', () => {
    const fishless = [dish('a', { protein: 'carne_blanca' }), dish('b', { protein: 'huevo' })]
    const slots = emptyWeek(WEEK).map((s, i) => (i < 2 ? { ...s, dishId: fishless[i].id } : { ...s, status: 'fuera' as const }))
    const score = scoreWeek({ dishes: fishless, rules: defaultRules(), history: [], slots })
    const fish = score.rules.find((r) => r.label === 'Pescado mínimo')!
    expect(fish).toMatchObject({ value: 0, target: '≥ 3', status: 'falta', points: -30 })
  })

  it('da la misma nota se construya como se construya (recorre la semana en orden)', () => {
    const { slots } = generateWeek(base(), 7, { attempts: 1 })
    const shuffled = [...slots].reverse().map((s) => ({ ...s, locked: !s.locked }))
    expect(scoreWeek(base({ slots: shuffled })).total).toBeCloseTo(scoreWeek(base({ slots })).total)
  })

  it('avisa de un plato bloqueado que incumple una regla dura, sin quitarlo', () => {
    const d = csvDishes()
    const lentejas = d.find((x) => x.name.startsWith('Lentejas'))!
    const slots = emptyWeek(WEEK).map((s, i) => (i === 0 || i === 4 ? { ...s, dishId: lentejas.id, locked: true } : s))
    const score = scoreWeek(base({ slots }))
    expect(score.warnings.map((w) => w.code)).toContain('D2')
    expect(ids(slots).filter((x) => x === lentejas.id)).toHaveLength(2)
  })

  it('desglose: una entrada por regla blanda activa (weekday_effort viene desactivada)', () => {
    expect(scoreWeek(base()).rules).toHaveLength(14)
    expect(scoreWeek(base()).rules.map((r) => r.code)).not.toContain('weekday_effort')
  })
})

describe('generateWeek', () => {
  it('rellena los 14 huecos sin incumplir reglas duras', () => {
    const r = generateWeek(base(), 1)
    expect(ids(r.slots).every(Boolean)).toBe(true)
    expect(r.score.warnings).toEqual([])
    expect(r.warnings).toEqual([])
  })

  it('misma semilla, misma semana', () => {
    expect(ids(generateWeek(base(), 42).slots)).toEqual(ids(generateWeek(base(), 42).slots))
  })

  it('dos semillas distintas dan semanas distintas', () => {
    expect(ids(generateWeek(base(), 1).slots)).not.toEqual(ids(generateWeek(base(), 2).slots))
  })

  it('la semilla devuelta reproduce la semana con un solo intento', () => {
    const r = generateWeek(base(), 123)
    expect(ids(generateWeek(base(), r.seed, { attempts: 1 }).slots)).toEqual(ids(r.slots))
  })

  it('respeta los huecos bloqueados, "fuera" y "libre"', () => {
    const d = csvDishes()
    const cena = d.find((x) => x.slot_fit === 'cena')!
    const slots = emptyWeek(WEEK).map((s, i) =>
      i === 1 ? { ...s, dishId: cena.id, locked: true } : i === 2 ? { ...s, status: 'fuera' as const } : i === 3 ? { ...s, status: 'libre' as const } : s,
    )
    const r = generateWeek(base({ slots }), 5)
    expect(r.slots[1].dishId).toBe(cena.id)
    expect(r.slots[2].dishId).toBeNull()
    expect(r.slots[3].dishId).toBeNull()
    expect(ids(r.slots).filter((x) => x === cena.id)).toHaveLength(1)
  })

  it('si un hueco se queda sin candidatos, relaja y avisa', () => {
    const only = [dish('a', { slot_fit: 'comida' }), dish('b', { slot_fit: 'cena' })]
    const r = generateWeek({ dishes: only, rules: defaultRules(), history: [], slots: emptyWeek(WEEK) }, 1, { attempts: 1 })
    expect(ids(r.slots).every(Boolean)).toBe(true)
    expect(r.warnings.some((w) => w.code === 'relajado')).toBe(true)
  })

  it('4 semanas seguidas, cada una con las anteriores como historial: sin errores de reglas duras', () => {
    let history: HistoryEntry[] = []
    const start = dayNumber(WEEK)
    for (let w = 0; w < 4; w++) {
      const weekStart = dateFromDay(start + 7 * w)
      const r = generateWeek(base({ history, slots: emptyWeek(weekStart) }), 100 + w)
      expect(r.score.warnings, `semana ${w + 1}`).toEqual([])
      expect(r.warnings, `semana ${w + 1}`).toEqual([])
      history = [...history, ...r.slots.filter((s) => s.dishId).map((s) => ({ date: s.date, meal: s.meal, dishId: s.dishId! }))]
    }
  })
})

describe('suggestAlternatives', () => {
  const r = generateWeek(base(), 3)
  const input = base({ slots: r.slots })
  const key = slotKey(r.slots[4])

  it('devuelve hasta 5 platos válidos, ordenados, sin el actual', () => {
    const alts = suggestAlternatives(input, key)
    expect(alts.length).toBeGreaterThan(0)
    expect(alts.length).toBeLessThanOrEqual(5)
    expect(alts.map((a) => a.dishId)).not.toContain(r.slots[4].dishId)
    const totals = alts.map((a) => a.total)
    expect([...totals].sort((x, y) => y - x)).toEqual(totals)
    for (const a of alts) {
      const slots = r.slots.map((s, i) => (i === 4 ? { ...s, dishId: a.dishId } : s))
      expect(scoreWeek(base({ slots })).warnings).toEqual([])
    }
  })

  it('excluye los platos descartados', () => {
    const first = suggestAlternatives(input, key)[0].dishId
    expect(suggestAlternatives(input, key, { exclude: [first] }).map((a) => a.dishId)).not.toContain(first)
  })

  it('explica los motivos ("añade pescado: 0 → 1")', () => {
    const fish = dish('pez', { protein: 'pescado_azul', slot_fit: 'comida' })
    const slots = emptyWeek(WEEK)
    const alts = suggestAlternatives({ dishes: [fish], rules: defaultRules(), history: [], slots }, slotKey(slots[0]))
    expect(alts[0].reasons).toContain('añade pescado: 0 → 1')
    expect(alts[0].reasons).toContain('añade pescado azul: 0 → 1')
  })
})
