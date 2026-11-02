import { describe, expect, it } from 'vitest'
import type { DishFields } from './catalog'
import { planImport } from './dishes'

const dish = (name: string): DishFields => ({
  name,
  slot_fit: 'ambas',
  carb: 'ninguno',
  protein: 'huevo',
  veg_level: 1,
  heaviness: 1,
  effort: 'rapido',
  main_ingredient: 'huevo',
  tags: [],
  preference: 1,
  notes: null,
})

describe('planImport', () => {
  it('actualiza los platos que ya existen sin distinguir mayúsculas ni espacios', () => {
    const existing = [{ id: 'a1', name: 'Tortilla de patatas' }]
    const { toInsert, toUpdate } = planImport(existing, [dish('  tortilla  DE patatas '), dish('Huevos rotos')])
    expect(toUpdate.map((d) => [d.id, d.name])).toEqual([['a1', 'Tortilla de patatas']])
    expect(toInsert.map((d) => d.name)).toEqual(['Huevos rotos'])
  })
})
