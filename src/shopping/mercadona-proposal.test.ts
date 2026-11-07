import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import { NO_DECISION, type Decision, type Need } from './list'
import { buildMercadonaProposal, type MercadonaCart } from './mercadona-proposal'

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
    amounts: [{ unit: 'ud', quantity: 4 }],
    toTaste: false,
    sources: [{ date: '2026-11-02', meal: 'comida', dishName: 'Plato', quantity: 4, unit: 'ud' }],
    ...patch,
  }) as Need

const decision = (patch: Partial<Decision> = {}): Decision => ({ ...NO_DECISION, product_id: 'p1', ...patch })

const cart = (lines: MercadonaCart['lines'] = [], version = 1): MercadonaCart => ({
  id: 'cart-1',
  version,
  lines,
  summary: { total: 0 },
})

function proposal(patch: {
  needs?: Need[]
  decisions?: Map<string, Decision>
  products?: Map<string, CatalogProduct>
  current?: Map<string, CatalogProduct>
  cart?: MercadonaCart
} = {}) {
  return buildMercadonaProposal({
    weekStart: '2026-11-02',
    listId: 'list-1',
    customerId: 'customer-1',
    context: 'datania',
    cart: patch.cart ?? cart(),
    needs: patch.needs ?? [need('tomate')],
    decisions: patch.decisions ?? new Map([['tomate', decision()]]),
    products: patch.products ?? new Map([['p1', product()]]),
    currentProducts: patch.current ?? new Map([['p1', product()]]),
  })
}

describe('buildMercadonaProposal sin cantidades', () => {
  it('añade una unidad si el producto no está en el carrito', () => {
    const p = proposal()
    expect(p.items).toHaveLength(1)
    expect(p.items[0]).toMatchObject({ productId: 'p1', requiredQty: 1, cartQty: 0, finalQty: 1, state: 'add' })
    expect(p.totalProposed).toBe(2.5)
  })

  it('no toca un producto que ya está en el carrito, aunque tenga otra cantidad', () => {
    const p = proposal({ cart: cart([{ product: { id: 'p1', price: 2.5 }, quantity: 3 }]) })
    expect(p.items[0]).toMatchObject({ state: 'covered', cartQty: 3, finalQty: 3 })
    expect(p.counts).toMatchObject({ add: 0, increase: 0, covered: 1 })
  })

  it('agrupa varios ingredientes con el mismo producto', () => {
    const p = proposal({
      needs: [need('tomate'), need('tomate triturado')],
      decisions: new Map([
        ['tomate', decision()],
        ['tomate triturado', decision()],
      ]),
    })
    expect(p.items).toHaveLength(1)
    expect(p.counts.add).toBe(1)
  })

  it('no envía comprado, quitado ni cubierto con «ya lo tengo»', () => {
    const p = proposal({
      needs: [need('a'), need('b'), need('c')],
      decisions: new Map([
        ['a', decision({ bought: true })],
        ['b', decision({ excluded: true })],
        ['c', decision({ have_all: true })],
      ]),
    })
    expect(p.items).toHaveLength(0)
    expect(p.pending).toHaveLength(0)
  })

  it('deja pendiente un ingrediente sin producto', () => {
    const p = proposal({ decisions: new Map([['tomate', decision({ product_id: null })]]) })
    expect(p.items).toHaveLength(0)
    expect(p.pending[0]).toMatchObject({ name: 'tomate', reason: 'Sin producto elegido' })
  })

  it('deja pendiente un producto que Mercadona ya no publica', () => {
    const p = proposal({ current: new Map([['p1', product({ published: false })]]) })
    expect(p.items).toHaveLength(0)
    expect(p.pending[0].reason).toContain('no publica')
  })

  it('envía igual si cambió el formato importado', () => {
    const p = proposal({
      products: new Map([['p1', product({ packaging: 'Formato antiguo' })]]),
      current: new Map([['p1', product({ packaging: 'Formato nuevo' })]]),
    })
    expect(p.items[0].state).toBe('add')
  })

  it('usa el mínimo de venta de un producto al peso', () => {
    const p = proposal({
      products: new Map([['p1', product({ selling_method: 'granel', pack_price: null, bulk_price: 10, min_amount: 0.25, size_format: 'kg' })]]),
      current: new Map([['p1', product({ selling_method: 'granel', pack_price: null, bulk_price: 10, min_amount: 0.25, size_format: 'kg' })]]),
    })
    expect(p.items[0]).toMatchObject({ requiredQty: 0.25, finalQty: 0.25, state: 'add' })
  })

  it('marca el total como incompleto si no hay precio', () => {
    const p = proposal({ current: new Map([['p1', product({ pack_price: null, reference_price: null })]]) })
    expect(p.totalProposed).toBeNull()
    expect(p.partial).toBe(true)
  })

  it('cambia la huella si cambia la versión del carrito', () => {
    const a = proposal({ cart: cart([], 1) })
    const b = proposal({ cart: cart([], 2) })
    expect(a.fingerprint).not.toBe(b.fingerprint)
  })
})
