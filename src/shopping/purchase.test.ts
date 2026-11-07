import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import { NO_DECISION, type Decision, type Need } from './list'
import { oneSaleUnit, purchaseFor } from './purchase'

const product = (patch: Partial<CatalogProduct> = {}): CatalogProduct => ({
  context: 'datania',
  id: 'p1',
  name: 'Producto',
  brand: null,
  category_id: 1,
  category: 'Despensa',
  thumbnail_url: null,
  photo_url: null,
  share_url: null,
  search: 'producto',
  packaging: 'Paquete',
  selling_method: 'envase',
  size: 1,
  size_format: 'ud',
  approx_size: false,
  is_pack: false,
  pack_size: null,
  total_units: null,
  drained_weight: null,
  usable_qty: 1,
  usable_unit: 'ud',
  usable_basis: 'contenido',
  min_amount: null,
  step: null,
  pack_price: 2.5,
  reference_price: 2.5,
  reference_unit: 'ud',
  bulk_price: null,
  price_date: '2026-11-02',
  published: true,
  unavailable_from: null,
  unavailable_weekdays: [],
  ...patch,
})

const need = (id: string, patch: Partial<Need> = {}): Need =>
  ({
    ingredient: { id, name: id, is_basic: false, section: 'Despensa', aliases: [] },
    amounts: [{ unit: 'ud', quantity: 3 }],
    toTaste: false,
    sources: [],
    ...patch,
  }) as Need

const decision = (patch: Partial<Decision> = {}): Decision => ({ ...NO_DECISION, product_id: 'p1', ...patch })

describe('purchaseFor: una unidad de venta por producto', () => {
  it('suma una unidad aunque la receta pida varias', () => {
    const result = purchaseFor({
      needs: [need('tomate')],
      decisions: new Map([['tomate', decision()]]),
      products: new Map([['p1', product()]]),
    })
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0].quantity).toBe(1)
    expect(result.totalKnown).toBe(2.5)
  })

  it('agrupa varios ingredientes que usan el mismo producto y lo cuenta una vez', () => {
    const result = purchaseFor({
      needs: [need('tomate'), need('tomate triturado')],
      decisions: new Map([
        ['tomate', decision()],
        ['tomate triturado', decision()],
      ]),
      products: new Map([['p1', product()]]),
    })
    expect(result.lines).toHaveLength(1)
    expect(result.lines[0].origins).toHaveLength(2)
    expect(result.totalKnown).toBe(2.5)
  })

  it('no cuenta lo que ya está cubierto o comprado', () => {
    const result = purchaseFor({
      needs: [need('a'), need('b')],
      decisions: new Map([
        ['a', decision({ have_all: true })],
        ['b', decision({ bought: true })],
      ]),
      products: new Map([['p1', product()]]),
    })
    expect(result.lines).toHaveLength(0)
  })

  it('deja pendiente un ingrediente sin producto', () => {
    const result = purchaseFor({
      needs: [need('a')],
      decisions: new Map([['a', decision({ product_id: null })]]),
      products: new Map(),
    })
    expect(result.lines).toHaveLength(0)
    expect(result.unassigned[0].reason).toBe('Sin producto elegido')
  })

  it('usa el mínimo de venta y su coste para un producto al peso', () => {
    const p = product({ selling_method: 'granel', pack_price: null, bulk_price: 10, min_amount: 0.25, size_format: 'kg' })
    expect(oneSaleUnit(p)).toEqual({ quantity: 0.25, cost: 2.5, price: 10 })
  })

  it('no suma un producto sin precio como cero', () => {
    const result = purchaseFor({
      needs: [need('a')],
      decisions: new Map([['a', decision()]]),
      products: new Map([['p1', product({ pack_price: null, reference_price: null })]]),
    })
    expect(result.totalKnown).toBe(0)
    expect(result.pendingPriceCount).toBe(1)
  })
})
