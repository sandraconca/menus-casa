import { describe, expect, it } from 'vitest'
import {
  BadIdeasError,
  DEFAULT_PREFERENCES,
  EMPTY_REQUEST,
  allergyHits,
  askedChips,
  buildMessages,
  effortFromMinutes,
  ideaToSave,
  matchIngredient,
  parseIdeas,
  sanitizeRequest,
  type DishSummary,
} from './ideas'

const dishes: DishSummary[] = [
  { id: 'd1', name: 'Poke de salmón', slot_fit: 'comida', carb: 'arroz', protein: 'pescado_azul', veg_level: 1, heaviness: 2, effort: 'normal', preference: 3 },
  { id: 'd2', name: 'Lentejas con verduras', slot_fit: 'comida', carb: 'legumbre', protein: 'legumbre', veg_level: 1, heaviness: 3, effort: 'normal', preference: 1 },
]

const idea = (over: Record<string, unknown> = {}) => ({
  name: 'Bowl de garbanzos asados',
  why: 'Vuestro poke, versión legumbre.',
  minutes: 25,
  slot_fit: 'comida',
  carb: 'legumbre',
  protein: 'legumbre',
  veg_level: 2,
  heaviness: 1,
  effort: 'rapido',
  main_ingredient: 'Garbanzo',
  tags: ['Tupper', 'tupper'],
  ingredients: [
    { name: 'Garbanzos cocidos', quantity: 0.4, unit: 'kg', section: 'Despensa' },
    { name: 'Comino', quantity: null, unit: null, section: 'Especias' },
    { name: 'garbanzos  cocidos', quantity: 100, unit: 'g', section: 'Despensa' },
  ],
  steps: ['1. Asa los garbanzos.', '  Monta   el bowl. '],
  ...over,
})

describe('sanitizeRequest', () => {
  it('descarta valores desconocidos y aplica límites', () => {
    const r = sanitizeRequest({
      slot: 'merienda',
      effort: 'rapido',
      heaviness: 'medio',
      proteins: ['pescado', 'tofu', 'pescado'],
      atHome: Array.from({ length: 20 }, (_, i) => ` Cosa  ${i} `),
      inspiredBy: ['a', 'b', 'c', 'd'],
      wish: 'x'.repeat(500),
      avoid: 'no es lista',
      similarTo: 42,
    })
    expect(r.slot).toBeNull()
    expect(r.effort).toBe('rapido')
    expect(r.heaviness).toBeNull()
    expect(r.proteins).toEqual(['pescado'])
    expect(r.atHome).toHaveLength(10)
    expect(r.atHome[0]).toBe('Cosa 0')
    expect(r.inspiredBy).toEqual(['a', 'b', 'c'])
    expect(r.wish).toHaveLength(300)
    expect(r.avoid).toEqual([])
    expect(r.similarTo).toBeNull()
  })

  it('acepta un cuerpo vacío', () => {
    expect(sanitizeRequest(null)).toEqual(EMPTY_REQUEST)
  })
})

describe('buildMessages', () => {
  it('incluye platos, favoritos, gustos y lo pedido, y pide json', () => {
    const { system, user } = buildMessages(
      { ...EMPTY_REQUEST, slot: 'cena', proteins: ['pescado'], atHome: ['Queso feta'], inspiredBy: ['d1'], avoid: ['Tortilla'] },
      dishes,
      { ...DEFAULT_PREFERENCES, dislikes: ['coliflor'], allergies: ['nuez'], tupper: true },
    )
    expect(system).toContain('json')
    expect(user).toContain('json')
    expect(user).toContain('Poke de salmón · comida · pescado_azul · arroz ★')
    expect(user).toContain('Lentejas con verduras · comida · legumbre · legumbre\n')
    expect(user).toContain('No les gusta: coliflor.')
    expect(user).toContain('Alergias e intolerancias (prohibido): nuez.')
    expect(user).toContain('tupper')
    expect(user).toContain('Para la cena')
    expect(user).toContain('pescado_blanco, pescado_azul o marisco')
    expect(user).toContain('Queso feta')
    expect(user).toContain('Inspirados en sus platos: Poke de salmón.')
    expect(user).toContain('Evita estos, ya los han visto: Tortilla.')
  })

  it('sin nada pedido, pide variedad', () => {
    expect(buildMessages(EMPTY_REQUEST, [], DEFAULT_PREFERENCES).user).toContain('Sorpréndelos')
  })
})

describe('parseIdeas', () => {
  it('limpia una idea válida', () => {
    const { ideas, dropped } = parseIdeas(JSON.stringify({ ideas: [idea()] }), [])
    expect(dropped).toBe(0)
    const [i] = ideas
    expect(i.main_ingredient).toBe('garbanzo')
    expect(i.effort).toBe('normal') // 25 min manda sobre «rapido»
    expect(i.tags).toEqual(['tupper'])
    expect(i.preference).toBe(1)
    expect(i.ingredients).toEqual([
      { name: 'Garbanzos cocidos', quantity: 400, unit: 'g', section: 'Despensa' },
      { name: 'Comino', quantity: null, unit: null, section: 'Otros' },
    ])
    expect(i.steps).toEqual(['1. Asa los garbanzos.', 'Monta el bowl.'])
  })

  it('quita las incompletas, las repetidas y las que ya tenéis', () => {
    const raw = {
      ideas: [
        idea(),
        idea({ name: 'bowl de garbanzos  asados' }),
        idea({ name: 'Lentejas con verduras' }),
        idea({ name: 'Sin proteína', protein: 'tofu' }),
        idea({ name: 'Sin pasos', steps: [] }),
        idea({ name: 'Sin ingredientes', ingredients: [{ name: '' }] }),
        idea({ name: 'Verdura rara', veg_level: 5 }),
      ],
    }
    const { ideas, dropped } = parseIdeas(JSON.stringify(raw), ['Lentejas con verduras'])
    expect(ideas.map((i) => i.name)).toEqual(['Bowl de garbanzos asados'])
    expect(dropped).toBe(6)
  })

  it('falla si no es JSON, falta la lista o no queda ninguna', () => {
    expect(() => parseIdeas('   ', [])).toThrow(BadIdeasError)
    expect(() => parseIdeas('{"platos": []}', [])).toThrow(BadIdeasError)
    expect(() => parseIdeas('{"ideas": [{"name": "x"}]}', [])).toThrow(BadIdeasError)
  })

  it('cantidades raras o unidades desconocidas quedan «al gusto»', () => {
    const { ideas } = parseIdeas(
      JSON.stringify({
        ideas: [idea({ ingredients: [{ name: 'Arroz', quantity: '200', unit: 'tazas' }, { name: 'Sal', quantity: -1, unit: 'g' }] })],
      }),
      [],
    )
    expect(ideas[0].ingredients.map((i) => [i.quantity, i.unit])).toEqual([
      [null, null],
      [null, null],
    ])
  })
})

it('effortFromMinutes: rápido es menos de 20 min', () => {
  expect(effortFromMinutes(15, 'elaborado')).toBe('rapido')
  expect(effortFromMinutes(20, 'rapido')).toBe('normal')
  expect(effortFromMinutes(45, 'rapido')).toBe('normal')
  expect(effortFromMinutes(60, 'rapido')).toBe('elaborado')
  expect(effortFromMinutes(null, 'rapido')).toBe('rapido')
})

describe('allergyHits', () => {
  const ing = (...names: string[]) => names.map((name) => ({ name, quantity: null, unit: null, section: 'Otros' as const }))
  it('encuentra plurales y tildes sin falsos parecidos', () => {
    expect(allergyHits({ name: 'Ensalada', ingredients: ing('Nueces', 'Lechuga') }, ['nuez', 'leche'])).toEqual(['nuez'])
    expect(allergyHits({ name: 'Tortilla', ingredients: ing('Huevos') }, ['Huevo', ' '])).toEqual(['Huevo'])
    expect(allergyHits({ name: 'Crema de cacahuete', ingredients: ing('Cacahuetes') }, ['cacahuete'])).toEqual(['cacahuete'])
  })
})

describe('guardar una idea', () => {
  const known = [
    { id: 'i1', name_norm: 'garbanzos cocidos', aliases: [] },
    { id: 'i2', name_norm: 'tomate cherry', aliases: ['Cherrys'] },
    { id: 'i3', name_norm: 'pepino', aliases: [] },
  ]

  it('reconoce ingredientes por nombre, alias o plural', () => {
    expect(matchIngredient('Garbanzos  Cocidos', known)).toBe('i1')
    expect(matchIngredient('cherrys', known)).toBe('i2')
    expect(matchIngredient('Pepinos', known)).toBe('i3')
    expect(matchIngredient('Zumaque', known)).toBeNull()
  })

  it('guarda los pasos corregidos: sin vacíos y uno por línea', () => {
    const [i] = parseIdeas(JSON.stringify({ ideas: [idea()] }), []).ideas
    const save = ideaToSave({ ...i, steps: ['  Asa los garbanzos\ncon comino. ', '', '   ', 'Monta el bowl.'] }, known)
    expect(save.steps).toBe('Asa los garbanzos con comino.\nMonta el bowl.')
  })

  it('prepara plato, pasos e ingredientes', () => {
    const [i] = parseIdeas(JSON.stringify({ ideas: [idea()] }), []).ideas
    const save = ideaToSave(i, known)
    expect(save.dish).toMatchObject({ name: 'Bowl de garbanzos asados', effort: 'normal', notes: 'Unos 25 min.' })
    expect(save.steps).toBe('1. Asa los garbanzos.\nMonta el bowl.')
    expect(save.ingredients).toEqual([
      { ingredient_id: 'i1', name: 'Garbanzos cocidos', name_norm: 'garbanzos cocidos', section: 'Despensa', quantity: 400, unit: 'g' },
      { ingredient_id: null, name: 'Comino', name_norm: 'comino', section: 'Otros', quantity: null, unit: null },
    ])
  })
})

it('askedChips resume lo pedido', () => {
  const chips = askedChips(
    { ...EMPTY_REQUEST, slot: 'comida', effort: 'normal', proteins: ['legumbre'], atHome: ['Queso feta'], inspiredBy: ['d1', 'zz'], wish: 'algo tipo bowl' },
    (id) => dishes.find((d) => d.id === id)?.name,
  )
  expect(chips).toEqual(['Comida', 'Normal', 'Legumbre', 'Con queso feta', 'Como «Poke de salmón»', 'algo tipo bowl'])
})
