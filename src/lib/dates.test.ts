import { describe, expect, it } from 'vitest'
import { startOfWeek, weekLabel, weekdayName } from './dates'

describe('dates', () => {
  it('el lunes es el inicio de su propia semana', () => {
    expect(startOfWeek(new Date(2026, 10, 2))).toEqual(new Date(2026, 10, 2))
  })

  it('el domingo pertenece a la semana que empezó el lunes anterior', () => {
    expect(startOfWeek(new Date(2026, 10, 8))).toEqual(new Date(2026, 10, 2))
  })

  it('etiqueta de semana dentro del mismo mes', () => {
    expect(weekLabel(new Date(2026, 10, 4))).toBe('Semana del 2 al 8 de noviembre')
  })

  it('etiqueta de semana que cruza de mes', () => {
    expect(weekLabel(new Date(2026, 11, 2))).toBe('Semana del 30 de noviembre al 6 de diciembre')
  })

  it('nombre del día en español', () => {
    expect(weekdayName(new Date(2026, 10, 4))).toBe('miércoles')
  })
})
