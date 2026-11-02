import { describe, expect, it } from 'vitest'
import { generateWeek, slotKey } from '../generator'
import { csvDishes, defaultRules } from '../generator/testData'
import { freezePast, isMonday, mondayOf, newWeekSlots, restoreLocks, slotTitle, weekRange } from './week'

const WEEK = '2026-11-02'

describe('fechas de la semana', () => {
  it('rango corto en el mismo mes y entre meses', () => {
    expect(weekRange(WEEK)).toBe('2 – 8 nov')
    expect(weekRange('2026-11-30')).toBe('30 nov – 6 dic')
  })

  it('lunes de cualquier día y validación del parámetro de la dirección', () => {
    expect(mondayOf('2026-11-08')).toBe(WEEK)
    expect(mondayOf(WEEK)).toBe(WEEK)
    expect(isMonday(WEEK)).toBe(true)
    expect(isMonday('2026-11-03')).toBe(false)
    expect(isMonday('2026-02-30')).toBe(false)
    expect(isMonday(null)).toBe(false)
  })

  it('título del hueco', () => {
    expect(slotTitle('2026-11-04', 'comida')).toBe('Miércoles 4 · Comida')
  })
})

describe('newWeekSlots', () => {
  it('aplica la plantilla de comidas fuera', () => {
    const slots = newWeekSlots(WEEK, [{ weekday: 2, meal: 'comida', status: 'fuera' }], '2026-11-01')
    expect(slots).toHaveLength(14)
    expect(slots.find((s) => slotKey(s) === '2026-11-03|comida')?.status).toBe('fuera')
    expect(slots.filter((s) => s.status === 'planificado')).toHaveLength(13)
  })

  it('a mitad de semana deja libres los días pasados y rellena desde hoy', () => {
    const slots = newWeekSlots(WEEK, [{ weekday: 2, meal: 'cena', status: 'fuera' }], '2026-11-04')
    const before = slots.filter((s) => s.date < '2026-11-04')
    expect(before.map((s) => s.status)).toEqual(['libre', 'libre', 'libre', 'libre'])
    expect(slots.filter((s) => s.date >= '2026-11-04').every((s) => s.status === 'planificado')).toBe(true)

    const input = { dishes: csvDishes(), rules: defaultRules(), history: [], slots }
    const { slots: out } = generateWeek(input, 3, { attempts: 5 })
    expect(out.filter((s) => s.dishId).map((s) => s.date).every((d) => d >= '2026-11-04')).toBe(true)
    expect(out.filter((s) => s.date >= '2026-11-04').every((s) => s.dishId)).toBe(true)
  })

  it('una semana ya pasada queda entera libre para apuntarla a mano', () => {
    expect(newWeekSlots(WEEK, [], '2026-11-20').every((s) => s.status === 'libre')).toBe(true)
  })
})

describe('regenerar a mitad de semana', () => {
  it('no toca los platos de días pasados y conserva los candados originales', () => {
    const input = { dishes: csvDishes(), rules: defaultRules(), history: [], slots: newWeekSlots(WEEK, [], '2026-11-01') }
    const first = generateWeek(input, 1, { attempts: 5 }).slots
    const today = '2026-11-05'
    const again = generateWeek({ ...input, slots: freezePast(first, today) }, 99, { attempts: 5 })
    const result = restoreLocks(again.slots, first)
    const past = (slots: typeof first) => slots.filter((s) => s.date < today).map((s) => s.dishId)
    expect(past(result)).toEqual(past(first))
    expect(result.every((s) => s.locked === false)).toBe(true)
  })
})
