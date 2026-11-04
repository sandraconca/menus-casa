import { describe, expect, it } from 'vitest'
import type { Slot } from '../generator'
import type { DishIngredient, Ingredient, Unit } from '../lib/recipes'
import {
  NO_DECISION,
  boughtDecision,
  buildList,
  formatAmounts,
  haveDecision,
  lineOf,
  weekIssues,
  weekNeeds,
  type Decision,
  type DishInfo,
  type Need,
} from './list'

const ing = (id: string, section: Ingredient['section'] = 'Despensa', is_basic = false): Ingredient => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  name_norm: id,
  section,
  is_basic,
  aliases: [],
})
const INGREDIENTS = new Map(
  [ing('arroz'), ing('cebolla', 'Fruta y verdura'), ing('huevo', 'Refrigerados'), ing('sal', 'Despensa', true), ing('lenteja seca'), ing('lenteja cocida'), ing('perejil', 'Fruta y verdura')].map((i) => [i.id, i]),
)
const dish = (id: string, servings_base = 2, status: DishInfo['ingredients_status'] = 'revisado'): DishInfo => ({
  id,
  name: `Plato ${id}`,
  servings_base,
  ingredients_status: status,
})
const DISHES = new Map([dish('A'), dish('B'), dish('C', 4), dish('S'), dish('V', 2, 'pendiente'), dish('Z')].map((d) => [d.id, d]))
let n = 0
const link = (dish_id: string, ingredient_id: string, quantity: number | null, unit: Unit | null): DishIngredient => ({
  id: `l${n++}`,
  dish_id,
  ingredient_id,
  quantity,
  unit,
  note: null,
})
const LINKS = [
  link('A', 'arroz', 300, 'g'),
  link('A', 'cebolla', 0.5, 'ud'),
  link('A', 'sal', null, null),
  link('B', 'arroz', 200, 'g'),
  link('B', 'cebolla', 100, 'g'),
  link('C', 'huevo', 8, 'ud'),
  link('S', 'cebolla', 1, 'ud'),
  link('V', 'lenteja seca', 80, 'g'),
  link('V', 'lenteja cocida', 400, 'g'),
  link('V', 'perejil', null, null),
]
const slot = (date: string, meal: Slot['meal'], dishId: string | null, extra: Partial<Slot> = {}): Slot => ({
  date,
  meal,
  status: 'planificado',
  dishId,
  sideDishId: null,
  locked: false,
  ...extra,
})
const needs = (slots: Slot[]) => weekNeeds(slots, DISHES, LINKS, INGREDIENTS, 2)
const amounts = (slots: Slot[], id: string) => needs(slots).find((x) => x.ingredient.id === id)?.amounts
const decision = (d: Partial<Decision>): Decision => ({ ...NO_DECISION, ...d })

describe('weekNeeds', () => {
  it('solo cuentan los huecos planificados con plato; el acompañamiento también', () => {
    const slots = [
      slot('2026-11-02', 'comida', 'A', { sideDishId: 'S' }),
      slot('2026-11-02', 'cena', 'B', { status: 'fuera' }),
      slot('2026-11-03', 'comida', 'B', { status: 'libre' }),
      slot('2026-11-03', 'cena', null),
    ]
    expect(amounts(slots, 'arroz')).toEqual([{ unit: 'g', quantity: 300 }])
    expect(amounts(slots, 'cebolla')).toEqual([{ unit: 'ud', quantity: 1.5 }])
    expect(needs(slots).find((x) => x.ingredient.id === 'cebolla')!.sources.map((s) => s.dishName)).toEqual(['Plato A', 'Plato S'])
  })

  it('un plato repetido cuenta cada vez; cantidades de la misma unidad se suman (0,3 kg + 200 g)', () => {
    const slots = [slot('2026-11-02', 'comida', 'A'), slot('2026-11-04', 'cena', 'A'), slot('2026-11-03', 'comida', 'B')]
    expect(amounts(slots, 'arroz')).toEqual([{ unit: 'g', quantity: 800 }])
    // Las fuentes van en orden de la semana.
    expect(needs(slots).find((x) => x.ingredient.id === 'arroz')!.sources.map((s) => [s.date, s.quantity])).toEqual([
      ['2026-11-02', 300],
      ['2026-11-03', 200],
      ['2026-11-04', 300],
    ])
  })

  it('g y ud no se suman entre sí; ingredientes parecidos siguen separados', () => {
    const slots = [slot('2026-11-02', 'comida', 'A'), slot('2026-11-02', 'cena', 'B'), slot('2026-11-03', 'cena', 'V')]
    expect(amounts(slots, 'cebolla')).toEqual([
      { unit: 'ud', quantity: 0.5 },
      { unit: 'g', quantity: 100 },
    ])
    expect(amounts(slots, 'lenteja seca')).toEqual([{ unit: 'g', quantity: 80 }])
    expect(amounts(slots, 'lenteja cocida')).toEqual([{ unit: 'g', quantity: 400 }])
  })

  it('receta para 4 y lista para 2: la mitad', () => {
    expect(amounts([slot('2026-11-02', 'comida', 'C')], 'huevo')).toEqual([{ unit: 'ud', quantity: 4 }])
  })

  it('«al gusto» queda sin cantidad, nunca como cero', () => {
    const sal = needs([slot('2026-11-02', 'comida', 'A')]).find((x) => x.ingredient.id === 'sal')!
    expect(sal).toMatchObject({ amounts: [], toTaste: true })
    expect(formatAmounts(sal.amounts, sal.toTaste)).toBe('al gusto')
    expect(formatAmounts([{ unit: 'g', quantity: 1500 }, { unit: 'ud', quantity: 0.5 }], true)).toBe('1,5 kg + ½ ud + al gusto')
  })

  it('avisos: platos sin ingredientes y con la receta por revisar, una vez cada uno', () => {
    const issues = weekIssues(
      [slot('2026-11-02', 'comida', 'V'), slot('2026-11-03', 'comida', 'V'), slot('2026-11-03', 'cena', 'Z'), slot('2026-11-04', 'cena', 'A')],
      DISHES,
      LINKS,
    )
    expect(issues.dishCount).toBe(4)
    expect(issues.noIngredients.map((d) => d.id)).toEqual(['Z'])
    expect(issues.pendingReview.map((d) => d.id)).toEqual(['V'])
  })
})

describe('ya tengo y en el carro', () => {
  const arroz = needs([slot('2026-11-02', 'comida', 'A'), slot('2026-11-03', 'comida', 'B')]).find((x) => x.ingredient.id === 'arroz')!

  it('500 g de arroz, ya tengo 100 g: faltan 400 g', () => {
    const line = lineOf(arroz, decision(haveDecision(lineOf(arroz), 'parte', 100)))
    expect(line).toMatchObject({ have: 'parte', pending: [{ unit: 'g', quantity: 400 }], toBuy: true })
  })

  it('tener más de lo necesario: no falta nada ni se compra', () => {
    const line = lineOf(arroz, decision({ have_qty: 900, have_unit: 'g' }))
    expect(line).toMatchObject({ have: 'todo', pending: [], toBuy: false })
  })

  it('«Todo» guarda la necesidad: si el menú pide más, la diferencia vuelve a faltar', () => {
    const todo = decision(haveDecision(lineOf(arroz), 'todo'))
    expect(todo).toMatchObject({ have_qty: 500, have_unit: 'g', have_all: true })
    const more = { ...arroz, amounts: [{ unit: 'g' as const, quantity: 800 }] }
    expect(lineOf(more, todo)).toMatchObject({ have: 'parte', pending: [{ unit: 'g', quantity: 300 }], toBuy: true })
  })

  it('«Todo» sin una sola cantidad (al gusto o varias unidades) cubre la línea', () => {
    const sal = needs([slot('2026-11-02', 'comida', 'A')]).find((x) => x.ingredient.id === 'sal')!
    expect(lineOf(sal).toBuy).toBe(true)
    expect(lineOf(sal, decision(haveDecision(lineOf(sal), 'todo')))).toMatchObject({ have: 'todo', toBuy: false })
  })

  it('«Todo» por cantidades deja pendiente la unidad nueva o la cantidad que crece', () => {
    const need: Need = {
      ingredient: ing('mezcla'),
      amounts: [
        { unit: 'g', quantity: 100 },
        { unit: 'ud', quantity: 2 },
      ],
      toTaste: false,
      sources: [],
    }
    const todo = decision(haveDecision(lineOf(need), 'todo'))
    expect(todo.have_amounts).toEqual([
      { unit: 'g', quantity: 100 },
      { unit: 'ud', quantity: 2 },
    ])
    const more: Need = { ...need, amounts: [
      { unit: 'g', quantity: 150 },
      { unit: 'ud', quantity: 2 },
      { unit: 'ml', quantity: 50 },
    ] }
    expect(lineOf(more, todo)).toMatchObject({
      have: 'parte',
      pending: [
        { unit: 'g', quantity: 50 },
        { unit: 'ml', quantity: 50 },
      ],
      toBuy: true,
    })
  })

  it('en el carro con varias unidades: guarda cada pendiente y se invalida si crece', () => {
    const need: Need = {
      ingredient: ing('mezcla'),
      amounts: [
        { unit: 'g', quantity: 100 },
        { unit: 'ud', quantity: 2 },
      ],
      toTaste: false,
      sources: [],
    }
    const line = lineOf(need)
    const bought = decision(boughtDecision(line, true))
    expect(bought.bought_amounts).toEqual([
      { unit: 'g', quantity: 100 },
      { unit: 'ud', quantity: 2 },
    ])
    const more: Need = { ...need, amounts: [
      { unit: 'g', quantity: 150 },
      { unit: 'ud', quantity: 2 },
    ] }
    expect(lineOf(more, bought)).toMatchObject({ bought: false, boughtStale: true })
  })

  it('en el carro: si después hace falta más, deja de contar como cogido', () => {
    const line = lineOf(arroz)
    const bought = decision(boughtDecision(line, true))
    expect(bought).toMatchObject({ bought: true, bought_qty: 500 })
    expect(lineOf(arroz, bought)).toMatchObject({ bought: true, boughtStale: false })
    const more = { ...arroz, amounts: [{ unit: 'g' as const, quantity: 700 }] }
    expect(lineOf(more, bought)).toMatchObject({ bought: false, boughtStale: true })
    expect(boughtDecision(line, false)).toEqual({ bought: false, bought_qty: null, bought_amounts: null })
  })
})

describe('buildList', () => {
  const slots = [slot('2026-11-02', 'comida', 'A'), slot('2026-11-02', 'cena', 'C'), slot('2026-11-03', 'comida', 'V')]
  const week = needs(slots)

  it('secciones en orden; básicos aparte salvo que se pidan; quitados aparte', () => {
    const list = buildList(week, new Map([['lenteja cocida', decision({ excluded: true })]]), [
      {
        id: 'x1', name: 'Papel de cocina', section: 'Otros', bought: false,
        product_id: null, context: null, buy_qty: null, buy_unit: null, buy_format: null, bought_qty: null,
      },
    ])
    expect(list.sections.map((s) => s.section)).toEqual(['Fruta y verdura', 'Refrigerados', 'Despensa', 'Otros'])
    expect(list.basics.map((l) => l.need.ingredient.id)).toEqual(['sal'])
    expect(list.excluded.map((l) => l.need.ingredient.id)).toEqual(['lenteja cocida'])
    expect(list.total).toBe(6) // cebolla, perejil, huevo, arroz, lenteja seca, papel
    const wanted = buildList(week, new Map([['sal', decision({ wanted: true })]]), [])
    expect(wanted.basics).toEqual([])
    expect(wanted.sections.find((s) => s.section === 'Despensa')!.items.map((i) => i.kind === 'line' && i.line.need.ingredient.id)).toContain('sal')
  })

  it('en el carro al final de su sección; lo que ya hay en casa, detrás y sin contar', () => {
    const list = buildList(
      week,
      new Map([
        ['arroz', decision({ bought: true, bought_qty: 300 })],
        ['lenteja seca', decision({ have_qty: 80, have_unit: 'g' })],
      ]),
      [],
    )
    const despensa = list.sections.find((s) => s.section === 'Despensa')!.items.map((i) => (i.kind === 'line' ? i.line.need.ingredient.id : ''))
    expect(despensa).toEqual(['lenteja cocida', 'arroz', 'lenteja seca'])
    expect([list.done, list.total]).toEqual([1, 5])
  })

  it('recalcular con lo mismo da lo mismo (sin descontar dos veces)', () => {
    const decisions = new Map([['arroz', decision({ have_qty: 100, have_unit: 'g' })]])
    expect(buildList(needs(slots), decisions, [])).toEqual(buildList(needs(slots), decisions, []))
    const arroz = buildList(needs(slots), decisions, []).sections.find((s) => s.section === 'Despensa')!.items[0]
    expect(arroz.kind === 'line' && arroz.line.pending).toEqual([{ unit: 'g', quantity: 200 }])
  })
})
