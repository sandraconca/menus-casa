import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import type { Ingredient } from '../lib/recipes'
import { NO_DECISION, type Decision, type Extra, type Need } from './list'
import { formatFingerprint, purchaseKey, type ManualPurchase } from './purchase'
import { buildShoppingSnapshot } from './mercadona-export'

const product: CatalogProduct = {
  context: 'datania',
  id: 'p',
  name: 'Producto',
  brand: null,
  category_id: 1,
  category: 'Despensa',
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
const ingredient: Ingredient = { id: 'i', name: 'Ingrediente', name_norm: 'i', section: 'Despensa', is_basic: false, aliases: [] }
const need: Need = { ingredient, amounts: [{ unit: 'g', quantity: 600 }], toTaste: false, sources: [] }
const bought: Decision = {
  ...NO_DECISION,
  product_id: 'p',
  product_state: 'elegido',
  bought: true,
  bought_qty: 500,
  bought_amounts: [{ unit: 'g', quantity: 500 }],
  have_qty: 200,
  have_unit: 'g',
}
const extra: Extra = {
  id: 'extra',
  name: 'Extra',
  section: 'Despensa',
  bought: true,
  bought_qty: 2,
  product_id: 'p',
  context: 'datania',
  buy_qty: 2,
  buy_unit: 'envases',
  buy_format: formatFingerprint(product),
}
const manual: ManualPurchase = { qty: 2, unit: 'envases', format: formatFingerprint(product) }

describe('buildShoppingSnapshot', () => {
  it('conserva comprado, ya tengo, extras, manuales y equivalencias sin credenciales', () => {
    const snapshot = buildShoppingSnapshot({
      weekStart: '2026-11-02',
      menuId: 'menu',
      listId: 'list',
      context: 'datania',
      diners: 2,
      needs: [need],
      decisions: new Map([['i', bought]]),
      products: new Map([['p', product]]),
      manual: new Map([[purchaseKey('list', 'datania', 'p'), manual]]),
      equivalences: new Map(),
      extras: [extra],
    })
    expect(snapshot.weekStart).toBe('2026-11-02')
    expect(snapshot.listId).toBe('list')
    expect(snapshot.decisions[0][1]).toMatchObject({ bought: true, bought_qty: 500, have_qty: 200, have_unit: 'g' })
    expect(snapshot.decisions[0][1].bought_amounts).toEqual([{ unit: 'g', quantity: 500 }])
    expect(snapshot.extras[0]).toMatchObject({ bought: true, bought_qty: 2, buy_qty: 2 })
    expect(snapshot.manual[0][1]).toEqual(manual)
    expect(JSON.stringify(snapshot)).not.toMatch(/token|cookie|service_role/i)
  })
})
