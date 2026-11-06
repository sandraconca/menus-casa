import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import type { Ingredient } from '../lib/recipes'
import { NO_DECISION, type Amount, type Decision, type Need } from './list'
import { formatFingerprint, type ExtraPurchase } from './purchase'
import { buildMercadonaProposal } from './mercadona-proposal'

const baseProduct: CatalogProduct = {
  context: 'datania',
  id: 'p',
  name: 'Producto de prueba',
  brand: null,
  category_id: 1,
  category: 'Arroz, legumbres y pasta › Arroz',
  packaging: 'Paquete',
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
}
const product = (patch: Partial<CatalogProduct> = {}) => ({ ...baseProduct, ...patch })
const ingredient = (id = 'arroz', isBasic = false): Ingredient => ({
  id,
  name: id,
  name_norm: id,
  section: 'Despensa',
  is_basic: isBasic,
  aliases: [],
})
const need = (amounts: Amount[], ing = ingredient()): Need => ({ ingredient: ing, amounts, toTaste: false, sources: [] })
const decision = (productId: string | null, patch: Partial<Decision> = {}): Decision => ({
  ...NO_DECISION,
  product_id: productId,
  product_state: productId ? 'elegido' : null,
  ...patch,
})
const cart = (lines: { quantity: number; price?: number }[], patch: { version?: number; total?: number } = {}) => ({
  id: 'cart-1',
  version: patch.version ?? 1,
  summary: { total: patch.total ?? lines.reduce((n, l) => n + (l.price ?? 2) * l.quantity, 0) },
  lines: lines.map((line) => ({
    product: { id: 'p', name: 'Producto de prueba', price: line.price ?? 2 },
    quantity: line.quantity,
    sources: ['+CT'],
  })),
})
const input = (overrides: Record<string, unknown> = {}) => ({
  weekStart: '2026-11-02',
  listId: 'list-1',
  customerId: 'cuenta-1',
  context: 'datania',
  cart: cart([{ quantity: 1 }]),
  needs: [need([{ unit: 'g', quantity: 600 }])],
  decisions: new Map([['arroz', decision('p')]]),
  products: new Map([['p', product()]]),
  currentProducts: new Map([['p', product()]]),
  manual: new Map(),
  equivalences: new Map(),
  extras: [] as ExtraPurchase[],
  ...overrides,
})

describe('buildMercadonaProposal: comparación 2 / 1 / 2 / 3', () => {
  it('necesita 2 y hay 1: propone aumentar a 2', () => {
    const result = buildMercadonaProposal(input())
    expect(result.items[0]).toMatchObject({
      productId: 'p',
      name: 'Producto de prueba',
      requiredQty: 2,
      cartQty: 1,
      finalQty: 2,
      state: 'increase',
    })
    expect(result.totalCurrent).toBe(2)
    expect(result.totalProposed).toBe(4)
    expect(result.partial).toBe(false)
  })

  it('necesita 2 y hay 2: ya cubierto, no cambia', () => {
    const result = buildMercadonaProposal(input({ cart: cart([{ quantity: 2 }]) }))
    expect(result.items[0]).toMatchObject({ requiredQty: 2, cartQty: 2, finalQty: 2, state: 'covered' })
    expect(result.totalProposed).toBe(4)
  })

  it('necesita 2 y hay 3: conserva 3', () => {
    const result = buildMercadonaProposal(input({ cart: cart([{ quantity: 3 }]) }))
    expect(result.items[0]).toMatchObject({ requiredQty: 2, cartQty: 3, finalQty: 3, state: 'covered' })
  })

  it('necesita 2 y no hay nada: añade 2', () => {
    const result = buildMercadonaProposal(input({ cart: cart([]) }))
    expect(result.items[0]).toMatchObject({ requiredQty: 2, cartQty: 0, finalQty: 2, state: 'add' })
  })
})

describe('buildMercadonaProposal: exclusiones y pendientes', () => {
  it('excluye lo marcado como comprado y conserva el producto ajeno del carrito', () => {
    const result = buildMercadonaProposal(
      input({ decisions: new Map([['arroz', decision('p', { bought: true })]]) }),
    )
    expect(result.items).toEqual([])
    expect(result.bought).toEqual([{ ingredientId: 'arroz', name: 'arroz', quantity: '600 g' }])
    expect(result.foreignLines).toEqual([{ productId: 'p', name: 'Producto de prueba', quantity: 1 }])
    expect(result.counts).toMatchObject({ add: 0, increase: 0, covered: 0, pending: 0 })
  })

  it('excluye básicos no pedidos y artículos quitados', () => {
    const basic = need([{ unit: 'g', quantity: 100 }], ingredient('sal', true))
    const excluded = need([{ unit: 'g', quantity: 100 }], ingredient('aceite'))
    const result = buildMercadonaProposal(
      input({
        needs: [basic, excluded],
        decisions: new Map([
          ['sal', decision('p')],
          ['aceite', decision('p', { excluded: true })],
        ]),
      }),
    )
    expect(result.items).toEqual([])
    expect(result.pending).toEqual([])
  })

  it('si el menú crece después de comprar, solo propone la diferencia pendiente', () => {
    const result = buildMercadonaProposal(
      input({
        needs: [need([{ unit: 'g', quantity: 900 }])],
        decisions: new Map([
          [
            'arroz',
            decision('p', {
              bought: true,
              bought_qty: 500,
              bought_amounts: [{ unit: 'g', quantity: 500 }],
            }),
          ],
        ]),
        cart: cart([]),
      }),
    )
    expect(result.items[0]).toMatchObject({ requiredQty: 1, cartQty: 0, finalQty: 1, state: 'add' })
    expect(result.pending).toEqual([])
  })

  it('deja pendiente un ingrediente sin producto', () => {
    const result = buildMercadonaProposal(
      input({ decisions: new Map([['arroz', decision(null)]]) }),
    )
    expect(result.items).toEqual([])
    expect(result.pending).toHaveLength(1)
    expect(result.pending[0].name).toBe('arroz')
    expect(result.partial).toBe(true)
    expect(result.totalProposed).toBe(2)
  })

  it('deja pendiente un formato a granel sin unidades de venta', () => {
    const granel = product({
      selling_method: 'granel',
      packaging: null,
      size: null,
      size_format: null,
      usable_qty: null,
      usable_unit: null,
      usable_basis: null,
      pack_price: null,
      reference_price: 10,
      bulk_price: 10,
      min_amount: 0.15,
      step: 0.15,
    })
    const result = buildMercadonaProposal(
      input({ products: new Map([['p', granel]]), cart: cart([]) }),
    )
    expect(result.items[0].state).toBe('pending')
    expect(result.items[0].reason).toBeTruthy()
    expect(result.partial).toBe(true)
  })
})

describe('buildMercadonaProposal: extras y precios', () => {
  it('incluye un extra pendiente sin duplicarlo con una línea del menú', () => {
    const extraProduct = product({ id: 'extra-product', name: 'Extra de prueba' })
    const extra: ExtraPurchase = {
      id: 'extra-1',
      name: 'Extra de prueba',
      section: 'Despensa',
      product: extraProduct,
      qty: 2,
      unit: 'envases',
      format: formatFingerprint(extraProduct),
    }
    const result = buildMercadonaProposal(
      input({
        cart: cart([]),
        needs: [],
        decisions: new Map(),
        extras: [extra],
        products: new Map([['extra-product', extra.product]]),
        currentProducts: new Map([['extra-product', extra.product]]),
      }),
    )
    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({ productId: 'extra-product', requiredQty: 2, state: 'add' })
  })

  it('muestra como pendiente un extra de texto sin producto', () => {
    const result = buildMercadonaProposal(
      input({
        cart: cart([]),
        needs: [],
        decisions: new Map(),
        pendingExtras: [{ name: 'Cereales', reason: 'extra manual sin producto de Mercadona asociado' }],
      }),
    )
    expect(result.pending).toHaveLength(1)
    expect(result.pending[0]).toMatchObject({ name: 'Cereales', reason: expect.stringContaining('sin producto') })
    expect(result.partial).toBe(true)
  })

  it('no propone un extra ya comprado', () => {
    const extra: ExtraPurchase = {
      id: 'extra-1',
      name: 'Extra comprado',
      section: 'Despensa',
      product: product({ id: 'extra-product' }),
      qty: 2,
      unit: 'envases',
      format: 'Paquete|500|g',
    }
    const result = buildMercadonaProposal(
      input({ cart: cart([]), needs: [], decisions: new Map(), extras: [extra], boughtExtraIds: new Set(['extra-1']) }),
    )
    expect(result.items).toEqual([])
  })

  it('detecta un cambio de precio y actualiza el total', () => {
    const result = buildMercadonaProposal(
      input({ cart: cart([{ quantity: 1, price: 2.5 }], { total: 2.5 }) }),
    )
    expect(result.priceChanges).toEqual([{ productId: 'p', name: 'Producto de prueba', from: 2.5, to: 2 }])
    expect(result.items[0].priceChanged).toBe(true)
    expect(result.totalProposed).toBe(4.5)
  })

  it('usa el precio actual de Mercadona, no el precio importado del snapshot', () => {
    const imported = product({ pack_price: 2 })
    const current = product({ pack_price: 2.4 })
    const result = buildMercadonaProposal(
      input({
        products: new Map([['p', imported]]),
        currentProducts: new Map([['p', current]]),
        cart: cart([]),
      }),
    )
    expect(result.items[0].priceTo).toBe(2.4)
    expect(result.totalProposed).toBe(4.8)
  })

  it('deja pendiente un producto nuevo que ya no está disponible', () => {
    const result = buildMercadonaProposal(
      input({
        currentProducts: new Map([['p', product({ published: false })]]),
        cart: cart([]),
      }),
    )
    expect(result.items[0].state).toBe('pending')
    expect(result.items[0].reason).toContain('no disponible')
    expect(result.totalProposed).toBe(0)
    expect(result.partial).toBe(true)
  })
})

describe('buildMercadonaProposal: vínculo', () => {
  it('cambia la huella con semana, lista, versión o líneas del carrito', () => {
    const base = buildMercadonaProposal(input())
    const otherWeek = buildMercadonaProposal(input({ weekStart: '2026-11-09' }))
    const otherList = buildMercadonaProposal(input({ listId: 'list-2' }))
    const otherVersion = buildMercadonaProposal(input({ cart: cart([{ quantity: 1 }], { version: 2 }) }))
    const otherLines = buildMercadonaProposal(input({ cart: cart([{ quantity: 1 }, { quantity: 2 }]) }))
    expect(new Set([base.fingerprint, otherWeek.fingerprint, otherList.fingerprint, otherVersion.fingerprint, otherLines.fingerprint]).size).toBe(5)
  })
})
