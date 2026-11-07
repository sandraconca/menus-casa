import { describe, expect, it } from 'vitest'
import { sectionForCategory } from './extras'

describe('sectionForCategory', () => {
  it('asigna una sección sensata sin crear ingredientes', () => {
    expect(sectionForCategory('Fruta y verdura › Fruta')).toBe('Fruta y verdura')
    expect(sectionForCategory('Carne › Vacuno')).toBe('Carne y pescado')
    expect(sectionForCategory('Marisco y pescado › Pescado fresco')).toBe('Carne y pescado')
    expect(sectionForCategory('Charcutería y quesos › Queso')).toBe('Refrigerados')
    expect(sectionForCategory('Huevos, leche y mantequilla › Leche')).toBe('Refrigerados')
    expect(sectionForCategory('Congelados › Pescado')).toBe('Congelados')
    expect(sectionForCategory('Cereales y galletas › Cereales')).toBe('Despensa')
    expect(sectionForCategory('Pizzas y platos preparados › Pizzas')).toBe('Otros')
  })
})
