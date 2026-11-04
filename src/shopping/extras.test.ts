import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import { defaultExtraQuantity, extraQuantityText, sectionForCategory } from './extras'

const base = {
  context: 'datania',
  id: 'x',
  name: 'Producto',
  brand: null,
  category_id: 1,
  category: 'Cereales y galletas › Cereales',
  packaging: 'Caja',
  selling_method: 'envase',
  size: 0.5,
  size_format: 'kg',
  approx_size: false,
  is_pack: false,
  pack_size: null,
  total_units: null,
  drained_weight: null,
  usable_qty: 500,
  usable_unit: 'g',
  usable_basis: 'contenido',
  min_amount: null,
  step: null,
  pack_price: 2,
  reference_price: 4,
  reference_unit: 'kg',
  bulk_price: null,
  published: true,
  unavailable_from: null,
  unavailable_weekdays: [],
  thumbnail_url: null,
  photo_url: null,
  share_url: null,
  search: 'producto',
  price_date: '2026-11-02',
} satisfies CatalogProduct

const p = (patch: Partial<CatalogProduct>): CatalogProduct => ({ ...base, ...patch })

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

describe('defaultExtraQuantity', () => {
  it('empieza por un envase en formato fijo', () => {
    expect(defaultExtraQuantity(base)).toEqual({ unit: 'envases', qty: 1 })
  })

  it('a granel empieza por el mínimo o el paso, convertido a la base', () => {
    const kg = p({ selling_method: 'granel', size_format: 'kg', size: null, usable_qty: null, usable_unit: null, usable_basis: null, min_amount: 0.15, step: 0.15 })
    expect(defaultExtraQuantity(kg)).toEqual({ unit: 'g', qty: 150 })
    const l = p({ selling_method: 'granel', size_format: 'l', size: null, usable_qty: null, usable_unit: null, usable_basis: null, min_amount: 0.5, step: 0.25 })
    expect(defaultExtraQuantity(l)).toEqual({ unit: 'ml', qty: 500 })
  })
})

it('texto de cantidad de compra', () => {
  expect(extraQuantityText(1, 'envases')).toBe('1 envase')
  expect(extraQuantityText(2, 'envases')).toBe('2 envases')
  expect(extraQuantityText(450, 'g')).toBe('450 g')
})
