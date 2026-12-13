import { describe, expect, it } from 'vitest'
import { dishCategory, normalizeName, searchKey } from './catalog'

describe('dishCategory', () => {
  it('agrupa los pescados', () => {
    expect(dishCategory('pescado_blanco', 1)).toBe('pescado')
    expect(dishCategory('pescado_azul', 0)).toBe('pescado')
    expect(dishCategory('marisco', 2)).toBe('pescado')
  })

  it('distingue carne, ave y embutido', () => {
    expect(dishCategory('carne_roja', 1)).toBe('carne')
    expect(dishCategory('carne_blanca', 1)).toBe('ave')
    expect(dishCategory('procesada', 1)).toBe('embutido')
  })

  it('lácteo es Queso', () => {
    expect(dishCategory('lacteo', 2)).toBe('queso')
  })

  it('sin proteína y verdura protagonista es Verdura; si no, Otro', () => {
    expect(dishCategory('ninguna', 2)).toBe('verdura')
    expect(dishCategory('ninguna', 1)).toBe('otro')
    expect(dishCategory('vegetal', 2)).toBe('otro')
  })

  it('un postre es Postre, sea cual sea su proteína', () => {
    expect(dishCategory('huevo', 0, 'postre')).toBe('postre')
    expect(dishCategory('huevo', 0, 'plato')).toBe('huevo')
    expect(dishCategory('ninguna', 2, 'acompanamiento')).toBe('verdura')
  })
})

describe('nombres', () => {
  it('normalizeName quita espacios sobrantes e ignora mayúsculas', () => {
    expect(normalizeName('  Cocido   Madrileño ')).toBe(normalizeName('cocido madrileño'))
  })

  it('normalizeName no ignora tildes (son platos distintos a efectos de guardar)', () => {
    expect(normalizeName('Puré')).not.toBe(normalizeName('Pure'))
  })

  it('searchKey ignora tildes para buscar', () => {
    expect(searchKey('Albóndigas')).toContain(searchKey('albondigas'))
  })
})
