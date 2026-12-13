import { describe, expect, it } from 'vitest'
import { dishFromForm, emptyForm, formFromDish, parseTags, selectCategory, selectVegLevel } from './dishForm'
import type { DishFields } from './catalog'

const base: DishFields = {
  name: 'Crema de calabacín',
  slot_fit: 'cena',
  carb: 'ninguno',
  protein: 'ninguna',
  veg_level: 2,
  heaviness: 1,
  effort: 'rapido',
  main_ingredient: 'calabacín',
  tags: ['cuchara'],
  preference: 1,
  notes: null,
  role: 'plato',
}

describe('formulario de plato', () => {
  it('pulsar Verdura pone verdura Protagonista y proteína ninguna', () => {
    const f = selectCategory({ ...emptyForm(), veg_level: 0 }, 'verdura')
    expect(f.category).toBe('verdura')
    expect(f.protein).toBe('ninguna')
    expect(f.veg_level).toBe(2)
  })

  it('bajar la verdura de un plato Verdura lo pasa a Otro', () => {
    const f = selectVegLevel(selectCategory(emptyForm(), 'verdura'), 1)
    expect(f.category).toBe('otro')
    expect(f.protein).toBe('ninguna')
    expect(f.veg_level).toBe(1)
  })

  it('bajar la verdura de otra categoría no cambia la categoría', () => {
    const f = selectVegLevel(selectCategory(emptyForm(), 'huevo'), 0)
    expect(f.category).toBe('huevo')
  })

  it('Pescado empieza en Blanco y Otro en Ninguna', () => {
    expect(selectCategory(emptyForm(), 'pescado').protein).toBe('pescado_blanco')
    expect(selectCategory(emptyForm(), 'otro').protein).toBe('ninguna')
  })

  it('volver a pulsar Pescado conserva el subtipo elegido', () => {
    const azul = { ...selectCategory(emptyForm(), 'pescado'), protein: 'pescado_azul' as const }
    expect(selectCategory(azul, 'pescado').protein).toBe('pescado_azul')
  })

  it('al editar, ninguna + verdura 2 se muestra como Verdura', () => {
    expect(formFromDish(base).category).toBe('verdura')
    expect(formFromDish({ ...base, veg_level: 1 }).category).toBe('otro')
  })

  it('ida y vuelta: formFromDish → dishFromForm devuelve el mismo plato', () => {
    expect(dishFromForm(formFromDish(base))).toEqual({ ok: true, dish: base })
  })

  it('un postre solo necesita el nombre (el resto no se usa en el menú)', () => {
    const r = dishFromForm({ ...emptyForm(), name: ' Bizcocho  de yogur ', role: 'postre' })
    expect(r).toMatchObject({ ok: true, dish: { name: 'Bizcocho de yogur', role: 'postre', protein: 'ninguna', carb: 'ninguno', main_ingredient: 'postre' } })
    expect(dishFromForm({ ...emptyForm(), role: 'postre' })).toEqual({ ok: false, errors: ['Falta el nombre.'] })
  })

  it('ida y vuelta de un postre', () => {
    const flan = { ...base, name: 'Flan', protein: 'huevo' as const, main_ingredient: 'huevo', role: 'postre' as const }
    expect(dishFromForm(formFromDish(flan))).toEqual({ ok: true, dish: flan })
  })

  it('exige nombre, proteína, hidrato e ingrediente', () => {
    const r = dishFromForm(emptyForm())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors).toHaveLength(4)
  })

  it('limpia nombre, ingrediente, etiquetas y notas', () => {
    const f = { ...formFromDish(base), name: '  Crema   de calabacín ', main_ingredient: ' Calabacín ', tags: 'Cuchara, , cuchara, verano', notes: '  ' }
    const r = dishFromForm(f)
    expect(r.ok && r.dish).toMatchObject({
      name: 'Crema de calabacín',
      main_ingredient: 'calabacín',
      tags: ['cuchara', 'verano'],
      notes: null,
    })
  })

  it('parseTags acepta comas y barras', () => {
    expect(parseTags('invierno|horno, tupper')).toEqual(['invierno', 'horno', 'tupper'])
  })
})
