import { describe, expect, it } from 'vitest'
import { emptyWeek, slotKey, type Slot } from '../generator'
import { csvDishes } from '../generator/testData'
import type { Dish } from './catalog'
import {
  copyWeek,
  forgottenDishes,
  forgottenTitle,
  overwritten,
  proposalSlots,
  proposalWeek,
  splitWeeks,
  summarize,
  weekCounts,
  weekGrid,
  type WeekRecord,
} from './history'

const dishes = csvDishes().map((d) => ({ ...d, tags: [], notes: null, ingredients_status: 'pendiente', servings_base: 2, recipe_steps: null }) as Dish)
const named = (start: string) => dishes.find((d) => d.name.startsWith(start))!

/** Semana con los platos dados en orden (lun comida, lun cena…); null = fuera. */
function week(weekStart: string, names: (string | null)[], menuId = weekStart): WeekRecord {
  const slots = emptyWeek(weekStart).map((s, i): Slot => {
    const name = names[i]
    if (name === undefined) return { ...s, status: 'libre' }
    if (name === null) return { ...s, status: 'fuera' }
    return { ...s, dishId: named(name).id }
  })
  return { menuId, weekStart, slots }
}

describe('splitWeeks', () => {
  it('separa la semana en curso, ordena las anteriores y deja fuera las futuras', () => {
    const r = splitWeeks([week('2026-10-19', []), week('2026-11-09', []), week('2026-11-02', []), week('2026-10-26', [])], '2026-11-02')
    expect(r.current?.weekStart).toBe('2026-11-02')
    expect(r.past.map((w) => w.weekStart)).toEqual(['2026-10-26', '2026-10-19'])
  })

  it('sin semanas', () => {
    expect(splitWeeks([], '2026-11-02')).toEqual({ current: null, past: [] })
  })
})

describe('summarize', () => {
  const w1 = week('2026-10-26', ['Lentejas', 'Tortilla francesa', null, 'Puré de calabaza', 'Poke de salmón'])
  const w2 = week('2026-10-19', ['Lentejas', 'Tortilla francesa', 'Cocido'])

  it('cuenta comidas en casa por categoría y los platos más repetidos', () => {
    const s = summarize([w1, w2], dishes)
    expect(s).toMatchObject({ weeks: 2, homeMeals: 7 })
    expect(s.bars).toEqual([
      { category: 'legumbre', n: 3 },
      { category: 'huevo', n: 2 },
      { category: 'verdura', n: 1 },
      { category: 'pescado', n: 1 },
    ])
    expect(s.top.map((t) => [t.dish.name, t.times])).toEqual([
      ['Lentejas con verduras y chorizo', 2],
      ['Tortilla francesa', 2],
    ])
  })

  it('el acompañamiento no cuenta como plato', () => {
    const w = week('2026-10-26', ['Sándwich'])
    w.slots[0] = { ...w.slots[0], sideDishId: named('Verduritas').id }
    expect(summarize([w], dishes).bars).toEqual([{ category: 'otro', n: 1 }])
  })

  it('platos olvidados: activos, no acompañamientos, ni en el resumen ni en las semanas que vienen', () => {
    const current = week('2026-11-02', ['Cocido'])
    const names = forgottenDishes(dishes, [w1], [current]).map((d) => d.name)
    expect(names).not.toContain('Lentejas con verduras y chorizo')
    expect(names).not.toContain('Cocido (pollo, verduras, garbanzos, fideos)')
    expect(names).not.toContain('Verduritas en tempura')
    expect(names).toContain('Poke de gambón')
    expect(names).toHaveLength(dishes.length - 1 - 4 - 1) // − acompañamiento − 4 del resumen − Cocido
    const withDessert = [...dishes, { ...dishes[0], id: 'flan', name: 'Flan', role: 'postre' as const }]
    expect(forgottenDishes(withDessert, [w1], [current]).map((d) => d.name)).not.toContain('Flan')
    expect(forgottenTitle(5)).toBe('Hace más de 5 semanas que no los coméis')
    expect(forgottenTitle(1)).toBe('No los comisteis la última semana')
  })
})

describe('cuadrícula de la semana', () => {
  it('2 × 7 con categoría, fuera y libre, y la línea de recuentos', () => {
    const w = week('2026-10-26', ['Lentejas', 'Tortilla francesa', null, 'Alitas'])
    const [lunch, dinner] = weekGrid(w, dishes)
    expect(lunch).toHaveLength(7)
    expect(lunch[0]).toMatchObject({ kind: 'plato', category: 'legumbre' })
    expect(lunch[1]).toEqual({ kind: 'fuera' })
    expect(lunch[2]).toEqual({ kind: 'libre' })
    expect(dinner[1]).toMatchObject({ kind: 'plato', category: 'ave' })
    expect(weekCounts(w, dishes)).toBe('Pescado 0 · Legumbre 1 · Carne y ave 1 · Huevo 1')
  })
})

describe('Proponer', () => {
  it('semana actual, o la siguiente si quedan menos de 3 días', () => {
    expect(proposalWeek('2026-11-02', '2026-11-02')).toBe('2026-11-02') // lunes
    expect(proposalWeek('2026-11-06', '2026-11-02')).toBe('2026-11-02') // viernes: quedan 3
    expect(proposalWeek('2026-11-07', '2026-11-02')).toBe('2026-11-09') // sábado: quedan 2
    expect(proposalWeek('2026-11-08', '2026-11-02')).toBe('2026-11-09') // domingo
  })

  it('huecos sin bloquear, desde hoy y que encajen en la toma del plato', () => {
    const slots = emptyWeek('2026-11-02').map((s, i) => (i === 4 ? { ...s, locked: true } : i === 5 ? { ...s, status: 'fuera' as const } : s))
    const keys = (d: Dish) => proposalSlots(slots, d, '2026-11-03').map(slotKey)
    expect(keys(named('Pizza integral de pavo'))).toEqual([
      '2026-11-03|cena', '2026-11-05|cena', '2026-11-06|cena', '2026-11-07|cena', '2026-11-08|cena',
    ])
    expect(keys(named('Cocido'))).toEqual([
      '2026-11-03|comida', '2026-11-05|comida', '2026-11-06|comida', '2026-11-07|comida', '2026-11-08|comida',
    ])
  })
})

describe('Repetir', () => {
  const source = week('2026-10-26', ['Lentejas', 'Tortilla francesa', null, 'Alitas'])
  source.slots[1] = { ...source.slots[1], sideDishId: named('Verduritas').id }

  it('copia por día de la semana y toma, y bloquea los platos copiados', () => {
    const out = copyWeek(source, '2026-11-09', null, [], '2026-11-03')
    expect(out[0]).toMatchObject({ date: '2026-11-09', dishId: named('Lentejas').id, locked: true })
    expect(out[1]).toMatchObject({ sideDishId: named('Verduritas').id, locked: true })
    expect(out[2]).toMatchObject({ status: 'fuera', dishId: null, locked: false })
    expect(out[13]).toMatchObject({ status: 'libre', dishId: null })
  })

  it('a mitad de semana no toca los días pasados', () => {
    const target = week('2026-11-02', ['Cocido', 'Pastina', 'Poke de pollo'], 'm').slots
    const out = copyWeek(source, '2026-11-02', target, [], '2026-11-03')
    expect(out[0].dishId).toBe(named('Cocido').id) // lunes, ya pasado
    expect(out[2]).toMatchObject({ status: 'fuera', dishId: null }) // martes, desde hoy
    expect(overwritten(target, out)).toBe(1) // Poke de pollo
  })
})
