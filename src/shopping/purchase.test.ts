import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from '../mercadona/adapter'
import type { Ingredient } from '../lib/recipes'
import { NO_DECISION, type Amount, type Decision, type Need } from './list'
import { equivalenceKey, formatFingerprint, purchaseFor, purchaseKey, type Equivalence, type ExtraPurchase, type ManualPurchase } from './purchase'

const base: CatalogProduct = {
  context: 'datania',
  id: 'p',
  name: 'Producto',
  brand: null,
  category_id: 1,
  category: 'Arroz, legumbres y pasta › Arroz',
  packaging: 'Paquete',
  selling_method: 'envase',
  size: 1,
  size_format: 'kg',
  approx_size: false,
  is_pack: false,
  pack_size: null,
  total_units: null,
  drained_weight: null,
  usable_qty: 1000,
  usable_unit: 'g',
  usable_basis: 'contenido',
  min_amount: null,
  step: null,
  pack_price: 1.2,
  reference_price: 1.2,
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

const prod = (patch: Partial<CatalogProduct> = {}): CatalogProduct => ({ ...base, ...patch })
const ing = (id: string, name = id, section: Ingredient['section'] = 'Despensa'): Ingredient => ({
  id,
  name,
  name_norm: id,
  section,
  is_basic: false,
  aliases: [],
})
const need = (ingredient: Ingredient, amounts: Amount[], toTaste = false): Need => ({ ingredient, amounts, toTaste, sources: [] })
const dec = (productId: string, patch: Partial<Decision> = {}): Decision => ({
  ...NO_DECISION,
  product_id: productId,
  product_state: 'elegido',
  ...patch,
})
const run = (
  needs: Need[],
  products: CatalogProduct[],
  opts: { decisions?: Map<string, Decision>; manual?: Map<string, ManualPurchase>; equivalences?: Map<string, Equivalence>; extras?: ExtraPurchase[] } = {},
) =>
  purchaseFor({
    listId: 'l1',
    context: 'datania',
    needs,
    products: new Map(products.map((p) => [p.id, p])),
    decisions: opts.decisions ?? new Map(needs.map((n) => [n.ingredient.id, dec(products[0]?.id ?? 'p')])),
    manual: opts.manual ?? new Map(),
    equivalences: opts.equivalences ?? new Map(),
    extras: opts.extras ?? [],
  })

const extra = (product: CatalogProduct, qty: number, unit: 'envases' | 'g' | 'ml' | 'ud' = 'envases'): ExtraPurchase => ({
  id: `x-${product.id}`,
  name: product.name,
  section: 'Despensa',
  product,
  qty,
  unit,
  format: formatFingerprint(product),
})

describe('purchaseFor: formatos y redondeo', () => {
  it('envase fijo: 1 kg en paquetes de 500 g son 2 paquetes, no 3', () => {
    const p = prod({ usable_qty: 500 })
    const r = run([need(ing('macarrones'), [{ unit: 'g', quantity: 1000 }])], [p])
    expect(r.lines[0]).toMatchObject({ unit: 'g', pending: 1000, packages: 2, purchaseQty: 1000, leftover: 0, cost: 2.4, status: 'auto' })
  })

  it('descuenta «ya tengo» antes de redondear', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 500 }])], [p], {
      decisions: new Map([['arroz', dec('p', { have_qty: 100, have_unit: 'g' })]]),
    })
    expect(r.lines[0]).toMatchObject({ pending: 400, packages: 1, leftover: 100, cost: 2 })
  })

  it('multipack: usa el total aprovechable del pack una sola vez', () => {
    const p = prod({ usable_qty: 360, pack_price: 4.2, is_pack: true, total_units: 6 })
    const r = run([need(ing('atun'), [{ unit: 'g', quantity: 400 }])], [p])
    expect(r.lines[0]).toMatchObject({ packages: 2, purchaseQty: 720, leftover: 320, cost: 8.4 })
  })

  it('peso escurrido: usa el aprovechable y lo marca', () => {
    const p = prod({ usable_qty: 150, usable_basis: 'escurrido', pack_price: 2.4 })
    const r = run([need(ing('feta'), [{ unit: 'g', quantity: 200 }])], [p])
    expect(r.lines[0]).toMatchObject({ packages: 2, purchaseQty: 300, leftover: 100, basis: 'escurrido' })
  })

  it('producto por piezas: huevos de 12 en 12', () => {
    const p = prod({ usable_qty: 12, usable_unit: 'ud', pack_price: 3.05 })
    const r = run([need(ing('huevos'), [{ unit: 'ud', quantity: 6 }])], [p])
    expect(r.lines[0]).toMatchObject({ packages: 1, purchaseQty: 12, cost: 3.05 })
  })

  it('peso variable: redondea el envase y lo marca aproximado', () => {
    const p = prod({ usable_qty: 560, approx_size: true, pack_price: 4.31 })
    const r = run([need(ing('pollo'), [{ unit: 'g', quantity: 500 }])], [p])
    expect(r.lines[0]).toMatchObject({ packages: 1, purchaseQty: 560, cost: 4.31, approximate: true })
  })

  it('granel: respeta mínimo y paso de 150 g', () => {
    const p = prod({
      name: 'Gambón',
      selling_method: 'granel',
      size_format: 'kg',
      usable_qty: null,
      usable_unit: null,
      usable_basis: null,
      pack_price: null,
      reference_price: 12.95,
      bulk_price: 12.95,
      min_amount: 0.15,
      step: 0.15,
    })
    const r = run([need(ing('gambon'), [{ unit: 'g', quantity: 400 }])], [p])
    expect(r.lines[0]).toMatchObject({ packages: null, purchaseQty: 450, leftover: 50, cost: 5.828, approximate: true })
  })

  it('envase sin contenido: no inventa la cantidad', () => {
    const p = prod({ usable_qty: null, usable_unit: null, usable_basis: null })
    const r = run([need(ing('raro'), [{ unit: 'g', quantity: 100 }])], [p])
    expect(r.lines[0]).toMatchObject({ purchaseQty: null, cost: null, status: 'review' })
    expect(r.lines[0].reasons.join(' ')).toContain('no dice cuánto')
  })

  it('precio desconocido: no cuenta como cero', () => {
    const p = prod({ pack_price: null })
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 500 }])], [p])
    expect(r.lines[0].cost).toBeNull()
    expect(r.lines[0].pricePending).toBe(true)
    expect(r.pendingPriceCount).toBe(1)
    expect(r.reviewCount).toBe(0)
    expect(r.totalKnown).toBe(0)
  })
})

describe('purchaseFor: agrupación y equivalencias', () => {
  it('la huella de formato cambia con el envase, no con el precio', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    expect(formatFingerprint({ ...p, pack_price: 99 })).toBe(formatFingerprint(p))
    expect(formatFingerprint({ ...p, usable_qty: 600 })).not.toBe(formatFingerprint(p))
    expect(formatFingerprint({ ...p, packaging: 'Caja' })).not.toBe(formatFingerprint(p))
  })

  it('una cantidad manual compartida se aplica una sola vez', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'p'), { qty: 3, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run(
      [need(ing('a'), [{ unit: 'g', quantity: 300 }]), need(ing('b'), [{ unit: 'g', quantity: 200 }])],
      [p],
      { decisions: new Map([['a', dec('p')], ['b', dec('p')]]), manual },
    )
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0]).toMatchObject({ packages: 3, cost: 6, manual: true, status: 'manual' })
    expect(r.lines[0].origins).toHaveLength(2)
  })

  it('suma dos ingredientes del mismo producto antes de redondear', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const r = run(
      [need(ing('tomate', 'Tomate'), [{ unit: 'g', quantity: 300 }]), need(ing('tomate2', 'Tomate frito'), [{ unit: 'g', quantity: 200 }])],
      [p],
      { decisions: new Map([['tomate', dec('p')], ['tomate2', dec('p')]]) },
    )
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0]).toMatchObject({ pending: 500, packages: 1, purchaseQty: 500 })
    expect(r.lines[0].origins.map((o) => o.ingredientId)).toEqual(['tomate', 'tomate2'])
  })

  it('convierte ud a g con una equivalencia revisada del mismo formato', () => {
    const p = prod({ id: 'cebolla', usable_qty: 1000, pack_price: 1.5 })
    const eq: Equivalence = { productId: 'cebolla', context: 'datania', format: formatFingerprint(p), pieceGrams: 150 }
    const r = run([need(ing('cebolla'), [{ unit: 'ud', quantity: 2 }])], [p], {
      decisions: new Map([['cebolla', dec('cebolla')]]),
      equivalences: new Map([[equivalenceKey('datania', 'cebolla'), eq]]),
    })
    expect(r.lines[0]).toMatchObject({ pending: 300, packages: 1, purchaseQty: 1000, approximate: true })
  })

  it('sin equivalencia no inventa el peso por pieza', () => {
    const p = prod({ id: 'cebolla', usable_qty: 1000 })
    const r = run([need(ing('cebolla'), [{ unit: 'ud', quantity: 2 }])], [p], {
      decisions: new Map([['cebolla', dec('cebolla')]]),
    })
    expect(r.lines[0]).toMatchObject({ purchaseQty: null, cost: null, status: 'review' })
    expect(r.lines[0].reasons.join(' ')).toContain('equivalencia')
    expect(r.pendingPriceCount).toBe(0)
    expect(r.reviewCount).toBe(1)
  })

  it('una equivalencia de otro formato no se aplica', () => {
    const p = prod({ id: 'cebolla', usable_qty: 1000 })
    const eq: Equivalence = { productId: 'cebolla', context: 'datania', format: 'otro-formato', pieceGrams: 150 }
    const r = run([need(ing('cebolla'), [{ unit: 'ud', quantity: 2 }])], [p], {
      decisions: new Map([['cebolla', dec('cebolla')]]),
      equivalences: new Map([[equivalenceKey('datania', 'cebolla'), eq]]),
    })
    expect(r.lines[0].status).toBe('review')
    expect(r.lines[0].purchaseQty).toBeNull()
  })

  it('no mezcla g y ud del mismo producto sin equivalencia', () => {
    const p = prod({ usable_qty: 1000 })
    const n = need(ing('mezcla'), [
      { unit: 'g', quantity: 200 },
      { unit: 'ud', quantity: 1 },
    ])
    const r = run([n], [p], { decisions: new Map([['mezcla', dec('p')]]) })
    expect(r.lines[0].status).toBe('review')
    expect(r.lines[0].purchaseQty).toBeNull()
  })
})

describe('purchaseFor: cantidad manual y cambios de formato', () => {
  it('aplica una cantidad manual por lista, contexto y producto', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'p'), { qty: 3, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 600 }])], [p], { manual })
    expect(r.lines[0]).toMatchObject({ packages: 3, purchaseQty: 1500, cost: 6, manual: true, status: 'manual' })
  })

  it('la cantidad manual de otra lista no se aplica', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('otra', 'datania', 'p'), { qty: 3, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 600 }])], [p], { manual })
    expect(r.lines[0]).toMatchObject({ packages: 2, manual: false, status: 'auto' })
  })

  it('si cambia el formato, la cantidad manual se invalida y avisa', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'p'), { qty: 3, unit: 'envases', format: 'formato-anterior' }],
    ])
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 600 }])], [p], { manual })
    expect(r.lines[0]).toMatchObject({ packages: 2, manual: false, status: 'review' })
    expect(r.lines[0].reasons.join(' ')).toContain('formato')
  })

  it('rechaza media unidad de envase', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'p'), { qty: 1.5, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 600 }])], [p], { manual })
    expect(r.lines[0].status).toBe('review')
    expect(r.lines[0].reasons.join(' ')).toContain('entero')
  })

  it('manual por debajo de lo necesario avisa pero se respeta', () => {
    const p = prod({ usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'p'), { qty: 1, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run([need(ing('arroz'), [{ unit: 'g', quantity: 800 }])], [p], { manual })
    expect(r.lines[0]).toMatchObject({ packages: 1, status: 'manual' })
    expect(r.lines[0].reasons.join(' ')).toContain('menos de lo necesario')
  })
})

describe('purchaseFor: avisos y líneas sin producto', () => {
  it('«al gusto» queda para revisar, no como cero', () => {
    const p = prod()
    const r = run([need(ing('sal'), [], true)], [p])
    expect(r.lines[0].status).toBe('review')
    expect(r.lines[0].purchaseQty).toBeNull()
    expect(r.lines[0].reasons.join(' ')).toContain('al gusto')
  })

  it('sin producto elegido, la línea queda fuera y se explica', () => {
    const r = run([need(ing('sal'), [{ unit: 'g', quantity: 10 }])], [], { decisions: new Map([['sal', NO_DECISION]]) })
    expect(r.lines).toEqual([])
    expect(r.unassigned).toEqual([{ ingredientId: 'sal', ingredientName: 'sal', pending: [{ unit: 'g', quantity: 10 }], reasons: ['Sin producto elegido'] }])
  })

  it('producto desaparecido del catálogo: línea pendiente con aviso', () => {
    const r = run([need(ing('sal'), [{ unit: 'g', quantity: 10 }])], [], { decisions: new Map([['sal', dec('fantasma')]]) })
    expect(r.unassigned[0].reasons.join(' ')).toContain('catálogo')
  })

  it('no cuenta lo quitado de la lista ni los básicos que nadie ha pedido', () => {
    const p = prod({ id: 'p', pack_price: 2 })
    const sal = { ...ing('sal'), is_basic: true }
    const sinLista = run(
      [need(ing('arroz'), [{ unit: 'g', quantity: 500 }]), need(sal, [{ unit: 'g', quantity: 10 }])],
      [p],
      {
        decisions: new Map([
          ['arroz', dec('p', { excluded: true })],
          ['sal', dec('p')],
        ]),
      },
    )
    expect(sinLista.lines).toEqual([])
    expect(sinLista.totalKnown).toBe(0)

    const conBasico = run([need(sal, [{ unit: 'g', quantity: 10 }])], [p], {
      decisions: new Map([['sal', dec('p', { wanted: true })]]),
    })
    expect(conBasico.lines).toHaveLength(1)
  })

  it('suma el coste conocido y cuenta las fechas de precios', () => {
    const p1 = prod({ id: 'a', pack_price: 2, price_date: '2026-11-02' })
    const p2 = prod({ id: 'b', pack_price: 3, price_date: '2026-11-02' })
    const r = run([need(ing('a'), [{ unit: 'g', quantity: 500 }]), need(ing('b'), [{ unit: 'g', quantity: 500 }])], [p1, p2], {
      decisions: new Map([['a', dec('a')], ['b', dec('b')]]),
    })
    expect(r.totalKnown).toBe(5)
    expect(r.priceDates).toEqual(['2026-11-02'])
  })
})

describe('purchaseFor: productos añadidos a mano', () => {
  it('un extra sin menú compra envases y calcula su importe', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const r = run([], [p], { extras: [extra(p, 2)] })
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0]).toMatchObject({
      packages: 2,
      purchaseQty: 1000,
      cost: 4,
      menu: { packages: 0, purchaseQty: 0, cost: 0 },
      extraCost: 4,
      status: 'auto',
    })
    expect(r.lines[0].extras).toHaveLength(1)
    expect(r.totalKnown).toBe(4)
  })

  it('suma extra y menú del mismo producto en un único importe', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const r = run([need(ing('cereales'), [{ unit: 'g', quantity: 600 }])], [p], {
      decisions: new Map([['cereales', dec('cereales')]]),
      extras: [extra(p, 2)],
    })
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0]).toMatchObject({
      packages: 4,
      purchaseQty: 2000,
      cost: 8,
      menu: { packages: 2, purchaseQty: 1000, cost: 4 },
      extraCost: 4,
    })
    expect(r.lines[0].extras[0]).toMatchObject({ qty: 2, unit: 'envases', packages: 2, cost: 4 })
  })

  it('quitar el extra conserva lo necesario para el menú', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const withExtra = run([need(ing('cereales'), [{ unit: 'g', quantity: 600 }])], [p], {
      decisions: new Map([['cereales', dec('cereales')]]),
      extras: [extra(p, 2)],
    })
    const without = run([need(ing('cereales'), [{ unit: 'g', quantity: 600 }])], [p], {
      decisions: new Map([['cereales', dec('cereales')]]),
    })
    expect(withExtra.lines[0].packages).toBe(4)
    expect(without.lines[0].packages).toBe(2)
    expect(without.lines[0].extras).toEqual([])
  })

  it('un ajuste manual del menú y un extra se suman sin sustituirse', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const manual = new Map<string, ManualPurchase>([
      [purchaseKey('l1', 'datania', 'cereales'), { qty: 1, unit: 'envases', format: formatFingerprint(p) }],
    ])
    const r = run([need(ing('cereales'), [{ unit: 'g', quantity: 600 }])], [p], {
      decisions: new Map([['cereales', dec('cereales')]]),
      manual,
      extras: [extra(p, 2)],
    })
    expect(r.lines[0]).toMatchObject({ packages: 3, cost: 6, manual: true, status: 'manual' })
    expect(r.lines[0].menu.packages).toBe(1)
  })

  it('repetir el mismo producto acumula la cantidad extra', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const r = run([], [p], { extras: [extra(p, 1), extra(p, 2)] })
    expect(r.lines).toHaveLength(1)
    expect(r.lines[0].packages).toBe(3)
    expect(r.lines[0].extras).toHaveLength(2)
  })

  it('un extra a granel respeta mínimo y paso; sin precio queda pendiente, no en cero', () => {
    const p = prod({
      id: 'granel',
      name: 'Granel',
      selling_method: 'granel',
      size_format: 'kg',
      usable_qty: null,
      usable_unit: null,
      usable_basis: null,
      pack_price: null,
      reference_price: 10,
      bulk_price: 10,
      min_amount: 0.15,
      step: 0.15,
    })
    const r = run([], [p], { extras: [extra(p, 400, 'g')] })
    expect(r.lines[0]).toMatchObject({ purchaseQty: 450, cost: 4.5, extraCost: 4.5 })
    const sinPrecio = { ...p, bulk_price: null, reference_price: null }
    const noPrice = run([], [sinPrecio], { extras: [extra(sinPrecio, 400, 'g')] })
    expect(noPrice.lines[0].cost).toBeNull()
    expect(noPrice.pendingPriceCount).toBe(1)
  })

  it('un extra con formato distinto se marca para revisar', () => {
    const p = prod({ id: 'cereales', name: 'Cereales', usable_qty: 500, pack_price: 2 })
    const stale = { ...extra(p, 1), format: 'formato-anterior' }
    const r = run([], [p], { extras: [stale] })
    expect(r.lines[0].status).toBe('review')
    expect(r.lines[0].reasons.join(' ')).toContain('formato')
  })
})
