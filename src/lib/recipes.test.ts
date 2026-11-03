import { describe, expect, it } from 'vitest'
import platosCsv from '../../datos/platos.csv?raw'
import recetasCsv from '../../datos/recetas.csv?raw'
import { validateDishCsv } from './csv'
import {
  formatQuantity,
  ingredientKey,
  normalizeUnit,
  parseQuantity,
  parseSection,
  planRecipeImport,
  recipeChanges,
  recipeSteps,
  usageCounts,
  validateRecipeCsv,
  type DishIngredient,
  type DraftRow,
} from './recipes'

const HEADER = 'plato;ingrediente;cantidad;unidad;seccion;basico;nota'
const dishes = validateDishCsv(platosCsv).rows.map(({ line, dish }) => ({ id: `d${line}`, name: dish.name, active: true }))
const id = (start: string) => dishes.find((d) => d.name.startsWith(start))!.id

describe('nombres y unidades', () => {
  it('nombre normalizado: minúsculas, sin tildes ni espacios sobrantes', () => {
    expect(ingredientKey('  Atún   en  ACEITE ')).toBe('atun en aceite')
    expect(ingredientKey('Albóndigas')).toBe(ingredientKey('albondigas'))
  })

  it('cantidades con coma decimal, siempre mayores que cero', () => {
    expect(['0,5', '0.25', '12', ' 400 '].map(parseQuantity)).toEqual([0.5, 0.25, 12, 400])
    expect(['0', '0,0', '-1', 'medio', '1,2,3', ''].map(parseQuantity)).toEqual([null, null, null, null, null, null])
  })

  it('unidades: kg y l pasan a g y ml; ud, unidad, unidades', () => {
    expect(normalizeUnit(0.3, 'kg')).toEqual({ quantity: 300, unit: 'g' })
    expect(normalizeUnit(1.5, 'L')).toEqual({ quantity: 1500, unit: 'ml' })
    expect(normalizeUnit(200, 'g')).toEqual({ quantity: 200, unit: 'g' })
    expect(normalizeUnit(2, 'unidades')).toEqual({ quantity: 2, unit: 'ud' })
    expect(normalizeUnit(1, 'pizca')).toBeNull()
    expect(formatQuantity(1500, 'g')).toBe('1,5 kg')
    expect(formatQuantity(0.5, 'ud')).toBe('½ ud')
    expect(formatQuantity(1.25, 'ud')).toBe('1¼ ud')
    expect(formatQuantity(0.3, 'ud')).toBe('0,3 ud')
    expect(formatQuantity(12, 'ud')).toBe('12 ud')
    expect(formatQuantity(null, null)).toBe('al gusto')
  })

  it('secciones sin importar mayúsculas ni tildes; vacía = Otros', () => {
    expect(parseSection('fruta y VERDURA')).toBe('Fruta y verdura')
    expect(parseSection('')).toBe('Otros')
    expect(parseSection('Bebidas')).toBeNull()
  })
})

describe('validateRecipeCsv', () => {
  it('datos/recetas.csv: válidas todas las filas de platos que existen', () => {
    const r = validateRecipeCsv(recetasCsv, dishes)
    const known = new Set(dishes.map((d) => ingredientKey(d.name)))
    const unknownLines = recetasCsv
      .replace(/^﻿/, '')
      .split(/\r?\n/)
      .map((l, i) => [i + 1, l.split(';')[0]] as const)
      .filter(([n, name]) => n > 1 && name && !known.has(ingredientKey(name)))
      .map(([n]) => n)
    expect(r.errors.map((e) => e.line)).toEqual(unknownLines)
    expect(r.rows.length).toBeGreaterThan(150)
    expect(new Set(r.rows.map((x) => x.dishId)).size).toBe(dishes.length)
  })

  it('lee cantidades, unidades, básicos y «al gusto»', () => {
    const csv = [
      HEADER,
      'albondigas con verduras y salsa de tomate;Cebolla;0,5;ud;Fruta y verdura;no;Media cebolla',
      'Albóndigas con verduras y salsa de tomate;Especias;;;Despensa;si;Al gusto · ajo en polvo',
      'Albóndigas con verduras y salsa de tomate;Arroz;0,3;kg;despensa;;',
    ].join('\n')
    const r = validateRecipeCsv(csv, dishes)
    expect(r.errors).toEqual([])
    expect(r.rows.map((x) => [x.dishId, x.ingredient.name, x.quantity, x.unit, x.ingredient.section, x.ingredient.isBasic])).toEqual([
      [id('Albóndigas'), 'Cebolla', 0.5, 'ud', 'Fruta y verdura', false],
      [id('Albóndigas'), 'Especias', null, null, 'Despensa', true],
      [id('Albóndigas'), 'Arroz', 300, 'g', 'Despensa', false],
    ])
  })

  it('errores con su número de fila', () => {
    const csv = [
      HEADER,
      'Plato inventado;Sal;1;g;Despensa;no;',
      'Tortilla francesa;;1;ud;Refrigerados;no;',
      'Tortilla francesa;Huevo;0;ud;Refrigerados;no;',
      'Tortilla francesa;Huevo;2;docenas;Refrigerados;no;',
      'Tortilla francesa;Sal;;;Despensa;si;un poco',
      'Tortilla francesa;Aceite;1;;Despensa;quizá;',
      'Tortilla francesa;Huevo;2;ud;Bebidas;no;',
      'Tortilla francesa;Queso;30;g;Refrigerados;no;',
      'Tortilla francesa;queso ;20;g;Refrigerados;no;',
    ].join('\n')
    const r = validateRecipeCsv(csv, [...dishes, { id: 'x', name: 'Plato viejo', active: false }])
    expect(r.rows.map((x) => x.line)).toEqual([9])
    expect(r.errors).toEqual([
      { line: 2, messages: ['no hay ningún plato «Plato inventado»'] },
      { line: 3, messages: ['falta el ingrediente'] },
      { line: 4, messages: ['cantidad no válida: «0» (mayor que 0, con coma decimal)'] },
      { line: 5, messages: ['unidad no válida: «docenas» (g, ml o ud)'] },
      { line: 6, messages: ['sin cantidad ni unidad: si es «al gusto», ponlo al principio de la nota'] },
      { line: 7, messages: ['«basico» no válido: «quizá» (si o no)', 'falta la unidad (g, ml o ud)'] },
      {
        line: 8,
        messages: ['sección no válida: «Bebidas» (Fruta y verdura, Carne y pescado, Refrigerados, Despensa, Congelados, Otros)'],
      },
      { line: 10, messages: ['ingrediente repetido en el plato (ya está en la fila 9)'] },
    ])
    expect(validateRecipeCsv(`${HEADER}\nPlato viejo;Sal;1;g;Despensa;no;`, [{ id: 'x', name: 'Plato viejo', active: false }]).errors[0].messages).toEqual([
      'el plato «Plato viejo» está desactivado',
    ])
  })

  it('cabecera incorrecta', () => {
    expect(validateRecipeCsv('plato;ingrediente\nA;B', dishes).errors).toEqual([
      { line: 1, messages: ['Faltan columnas en la cabecera: cantidad, unidad, seccion, basico.'] },
    ])
  })
})

describe('planRecipeImport', () => {
  const csv = [
    HEADER,
    'Tortilla francesa;Huevo;2;ud;Refrigerados;no;',
    'Tortilla francesa;Sal;;;Despensa;si;al gusto',
    'Lentejas con verduras y chorizo;Cebolla;1;ud;Fruta y verdura;no;',
    'Lentejas con verduras y chorizo;Huevo;1;ud;Refrigerados;no;',
    'Cocido (pollo, verduras, garbanzos, fideos);Fideos;80;g;Despensa;no;',
  ].join('\n')
  const { rows } = validateRecipeCsv(csv, dishes)

  it('crea solo los ingredientes nuevos (una vez) y no toca platos revisados', () => {
    const plan = planRecipeImport(rows, [{ name_norm: 'sal' }], new Map([[id('Cocido'), 'revisado']]))
    expect(plan.newIngredients.map((i) => [i.name, i.name_norm, i.section, i.is_basic])).toEqual([
      ['Huevo', 'huevo', 'Refrigerados', false],
      ['Cebolla', 'cebolla', 'Fruta y verdura', false],
    ])
    expect(plan.dishIds).toEqual([id('Tortilla francesa'), id('Lentejas')])
    expect(plan.rows).toHaveLength(4)
    expect(plan.reviewed).toEqual(['Cocido (pollo, verduras, garbanzos, fideos)'])
  })
})

describe('ficha y editor', () => {
  it('pasos: uno por línea, sin vacías ni numeración escrita a mano', () => {
    expect(recipeSteps('1. Precalienta el horno.\r\n\n  2) Corta las patatas  \nHornea')).toEqual([
      'Precalienta el horno.',
      'Corta las patatas',
      'Hornea',
    ])
    expect(recipeSteps(null)).toEqual([])
    expect(recipeSteps('  \n ')).toEqual([])
  })

  it('en cuántos platos sale cada ingrediente', () => {
    expect(usageCounts([{ ingredient_id: 'a' }, { ingredient_id: 'b' }, { ingredient_id: 'a' }])).toEqual(new Map([['a', 2], ['b', 1]]))
  })

  it('al guardar: añade, cambia y quita solo lo necesario; al gusto = sin cantidad', () => {
    const saved: DishIngredient[] = [
      { id: 'l1', dish_id: 'd', ingredient_id: 'cebolla', quantity: 0.5, unit: 'ud', note: null },
      { id: 'l2', dish_id: 'd', ingredient_id: 'sal', quantity: null, unit: null, note: 'al gusto' },
      { id: 'l3', dish_id: 'd', ingredient_id: 'arroz', quantity: 200, unit: 'g', note: null },
      { id: 'l4', dish_id: 'd', ingredient_id: 'queso', quantity: 50, unit: 'g', note: null },
    ]
    const draft: DraftRow[] = [
      { id: 'l1', ingredientId: 'cebolla', qty: '0,5', unit: 'ud', note: null },
      { id: 'l2', ingredientId: 'sal', qty: '', unit: null, note: 'al gusto' },
      { id: 'l3', ingredientId: 'arroz', qty: '250', unit: 'g', note: null },
      { ingredientId: 'perejil', qty: '', unit: null, note: null },
      { ingredientId: 'tomate', qty: '0', unit: 'g', note: null },
    ]
    expect(recipeChanges(saved, draft)).toEqual({
      inserts: [{ ingredientId: 'perejil', quantity: null, unit: null, note: null }],
      updates: [{ id: 'l3', quantity: 250, unit: 'g' }],
      deletes: ['l4'],
      invalid: ['tomate'],
    })
  })
})
