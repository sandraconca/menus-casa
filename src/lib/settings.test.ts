import { describe, expect, it } from 'vitest'
import { DEFAULT_RULES, type Rule } from '../generator'
import {
  addLimit,
  defaultGrid,
  groupRules,
  importanceOf,
  limitSuggestions,
  nextDefault,
  readLimits,
  restorePlan,
  stepValue,
  writeLimits,
} from './settings'

const rules = (): Rule[] => DEFAULT_RULES.map((r, i) => ({ ...r, id: `r${i}` }))

describe('importancia', () => {
  it('3/6/12 son baja/media/alta; otros pesos marcan la más cercana', () => {
    expect([3, 6, 12].map(importanceOf)).toEqual(['Baja', 'Media', 'Alta'])
    expect([1, 2, 4].map(importanceOf)).toEqual(['Baja', 'Baja', 'Baja'])
    expect([5, 8].map(importanceOf)).toEqual(['Media', 'Media'])
    expect([10, 20].map(importanceOf)).toEqual(['Alta', 'Alta'])
  })
})

describe('reglas agrupadas', () => {
  it('grupos y nombres cortos del mockup, con su valor y su importancia', () => {
    const groups = groupRules(rules())
    expect(groups.map((g) => g.title)).toEqual(['Proteínas', 'Variedad', 'Verdura y ligereza', 'Premios'])
    expect(groups[0].items.map((i) => [i.name, i.value?.n, i.value?.unit, i.importance])).toEqual([
      ['Pescado', 3, 'mínimo', 'Alta'],
      ['Pescado azul', 1, 'mínimo', 'Baja'],
      ['Legumbres', 2, 'mínimo', 'Media'],
      ['Carne y ave', 3, 'máximo', 'Media'],
      ['Embutido', 1, 'máximo', 'Media'],
      ['Huevo', 4, 'máximo', 'Baja'],
    ])
    expect(groups[1].items.map((i) => [i.name, i.hard, i.value?.n])).toEqual([
      ['No repetir plato', true, 10],
      ['Límite por ingrediente', true, undefined],
      ['Cada hidrato', false, 2],
      ['Hidrato distinto en comida y cena', false, undefined],
      ['Proteína distinta en comida y cena', false, undefined],
    ])
    expect(groups[3].items.map((i) => [i.name, i.rule.active])).toEqual([
      ['Platos que hace tiempo que no coméis', true],
      ['Favoritos', true],
      ['Platos sencillos entre semana', false],
    ])
  })

  it('una regla desconocida va a «Otras» con su texto', () => {
    const extra: Rule = { id: 'x', code: 'nueva', label: 'Regla nueva', kind: 'blanda', params: {}, weight: 6, active: true }
    expect(groupRules([...rules(), extra]).at(-1)).toMatchObject({ title: 'Otras', items: [{ name: 'Regla nueva' }] })
  })

  it('− / + respeta los límites del valor', () => {
    const [fish] = groupRules(rules())[0].items
    expect(stepValue(fish, 1)).toMatchObject({ min: 4, protein: ['pescado_blanco', 'pescado_azul', 'marisco'] })
    const zero = groupRules([{ ...fish.rule, params: { ...fish.rule.params, min: 0 } }])[0].items[0]
    expect(stepValue(zero, -1)).toBeNull()
  })
})

describe('restaurar valores por defecto', () => {
  it('actualiza solo lo cambiado, añade lo que falta y quita lo que sobra', () => {
    const current = rules()
    current[2] = { ...current[2], weight: 6, params: { ...current[2].params, min: 5 } } // pescado
    current[16] = { ...current[16], active: true } // sencillos entre semana
    const withoutVeg = current.filter((r) => r.code !== 'veg_daily')
    withoutVeg.push({ id: 'old', code: 'no_consecutive_main', label: 'Antigua', kind: 'dura', params: {}, weight: 1, active: true })
    const plan = restorePlan(withoutVeg, DEFAULT_RULES)
    expect(plan.updates.map((u) => u.id)).toEqual(['r2', 'r16'])
    expect(plan.updates[0].patch).toMatchObject({ weight: 10, params: { min: 3 } })
    expect(plan.inserts.map((r) => r.code)).toEqual(['veg_daily'])
    expect(plan.deletes).toEqual(['old'])
  })

  it('sin cambios no hace nada', () => {
    expect(restorePlan(rules(), DEFAULT_RULES)).toEqual({ updates: [], inserts: [], deletes: [] })
  })
})

describe('límite por ingrediente', () => {
  const params = DEFAULT_RULES.find((r) => r.code === 'max_main_per_week')!.params

  it('lee y escribe «Cualquier otro» y las excepciones', () => {
    const limits = readLimits(params)
    expect(limits).toEqual({
      fallback: 1,
      rows: [
        { name: 'atún', max: null },
        { name: 'carne picada', max: 2 },
        { name: 'huevo', max: 2 },
        { name: 'pollo', max: null },
      ],
    })
    const changed = { ...limits, fallback: 2, rows: limits.rows.filter((r) => r.name !== 'huevo') }
    expect(writeLimits(params, changed)).toEqual({ default: 2, limits: { atún: null, 'carne picada': 2, pollo: null } })
  })

  it('añadir: en minúsculas, sin repetir aunque cambien tildes o mayúsculas', () => {
    const limits = readLimits(params)
    expect(addLimit(limits, '  Salmón ')?.rows.map((r) => r.name)).toContain('salmón')
    expect(addLimit(limits, 'Atun')).toBeNull()
    expect(addLimit(limits, '   ')).toBeNull()
  })

  it('sugiere los ingredientes de los platos que aún no tienen excepción', () => {
    expect(limitSuggestions(['Pollo', 'salmón', 'Salmon', 'garbanzo', ''], readLimits(params))).toEqual(['garbanzo', 'salmón'])
  })
})

describe('comidas fuera fijas', () => {
  it('cuadrícula 7 × 2 y ciclo en casa → fuera → libre', () => {
    const [lunch, dinner] = defaultGrid([
      { weekday: 4, meal: 'comida', status: 'fuera' },
      { weekday: 7, meal: 'cena', status: 'libre' },
    ])
    expect(lunch).toEqual(['casa', 'casa', 'casa', 'fuera', 'casa', 'casa', 'casa'])
    expect(dinner[6]).toBe('libre')
    expect(['casa', 'fuera', 'libre'].map((s) => nextDefault(s as 'casa'))).toEqual(['fuera', 'libre', 'casa'])
  })
})
