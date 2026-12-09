import { describe, expect, it } from 'vitest'
import { buildCompleteMessages, parseCompletion, sanitizeComplete } from './completeRecipe'

describe('sanitizeComplete', () => {
  it('recorta y valida lo que manda la pantalla', () => {
    const r = sanitizeComplete({
      name: '  Cocido  ',
      notes: 'Lleva pollo, verduras, garbanzos y fideos.',
      servings: 99,
      ingredients: [
        { name: 'Garbanzos', quantity: 400, unit: 'g', note: 'cocidos' },
        { name: 'Sal', quantity: 5, unit: 'pizca' },
        { name: '', quantity: 1, unit: 'ud' },
        'basura',
      ],
      steps: 42,
    })
    expect(r).toEqual({
      name: 'Cocido',
      notes: 'Lleva pollo, verduras, garbanzos y fideos.',
      servings: 2,
      ingredients: [
        { name: 'Garbanzos', quantity: 400, unit: 'g', note: 'cocidos' },
        { name: 'Sal', quantity: null, unit: null, note: null },
      ],
      steps: '',
    })
    expect(sanitizeComplete({ name: 'x' })).toBeNull()
    expect(sanitizeComplete(null)).toBeNull()
  })
})

describe('buildCompleteMessages', () => {
  it('incluye nombre, notas, ingredientes con cantidad y pasos actuales', () => {
    const { system, user } = buildCompleteMessages({
      name: 'Albóndigas en salsa de tomate',
      notes: 'Con verduras.',
      servings: 2,
      ingredients: [
        { name: 'Albóndigas de cerdo', quantity: 12, unit: 'ud', note: 'Uso 12 albóndigas' },
        { name: 'Ajo', quantity: null, unit: null, note: null },
      ],
      steps: 'Dora las albóndigas.',
    })
    expect(system).toContain('json')
    expect(user).toContain('Sus notas: Con verduras.')
    expect(user).toContain('- Albóndigas de cerdo: 12 ud (Uso 12 albóndigas)')
    expect(user).toContain('- Ajo: al gusto')
    expect(user).toContain('Dora las albóndigas.')
  })
  it('sin ingredientes, pide la lista completa', () => {
    expect(buildCompleteMessages({ name: 'Cocido', notes: null, servings: 2, ingredients: [], steps: '' }).user).toContain('Aún no tiene ingredientes')
  })
})

describe('parseCompletion', () => {
  it('lee pasos, ingredientes nuevos (sin repetir los que ya hay) y avisos', () => {
    const c = parseCompletion(
      JSON.stringify({
        steps: ['1. Pica la cebolla.', '  Dora la carne. ', ''],
        add: [
          { name: 'Fideos', quantity: 80, unit: 'g', section: 'Despensa' },
          { name: 'garbanzos', quantity: 400, unit: 'g', section: 'Despensa' },
          { name: 'Sal', quantity: null, unit: null, section: 'Despensa' },
        ],
        check: [{ name: 'Albóndigas', reason: 'Parecen muchas.' }, { name: 'x' }],
      }),
      ['Garbanzos'],
    )
    expect(c.steps).toEqual(['Pica la cebolla.', 'Dora la carne.'])
    expect(c.add.map((a) => a.name)).toEqual(['Fideos', 'Sal'])
    expect(c.add[1]).toMatchObject({ quantity: null, unit: null })
    expect(c.check).toEqual([{ name: 'Albóndigas', reason: 'Parecen muchas.' }])
  })
  it('falla si no hay pasos o no es json', () => {
    expect(() => parseCompletion('{"steps": []}')).toThrow()
    expect(() => parseCompletion('hola')).toThrow()
  })
})
