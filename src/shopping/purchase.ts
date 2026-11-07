// Compra por producto: una unidad de venta por producto elegido. No calcula envases,
// equivalencias ni cantidades de receta; esas cantidades se quedan en la ficha del plato.
// Las columnas antiguas de compra siguen en la base de datos, pero Compra ya no las usa.
import type { CatalogProduct } from '../mercadona/adapter'
import { NO_DECISION, lineOf, type Decision, type Need } from './list'

export type PurchaseUnit = 'envases' | 'g' | 'ml' | 'ud'
export type Equivalence = { productId: string; context: string; format: string; pieceGrams: number }
export type ManualPurchase = { qty: number; unit: PurchaseUnit; format: string }

export type PurchaseOrigin = {
  ingredientId: string
  ingredientName: string
  sources: Need['sources']
}

export type ExtraPurchase = {
  id: string
  name: string
  section: string
  product: CatalogProduct
}

export type PurchaseLine = {
  product: CatalogProduct
  origins: PurchaseOrigin[]
  /** 1 para un envase; la cantidad mínima de venta para productos al peso. */
  quantity: number
  /** Coste de esa unidad; null si no hay precio. */
  cost: number | null
  /** Precio unitario de la ficha actual; null si no se puede estimar. */
  price: number | null
  pricePending: boolean
  granel: boolean
}

export type Unassigned = {
  ingredientId: string
  ingredientName: string
  reason: string
}

export type PurchaseResult = {
  lines: PurchaseLine[]
  unassigned: Unassigned[]
  totalKnown: number
  /** Productos con precio desconocido: no se suman como cero. */
  pendingPriceCount: number
  priceDates: string[]
}

export type PurchaseInput = {
  needs: Need[]
  decisions: Map<string, Decision>
  products: Map<string, CatalogProduct>
  extras?: ExtraPurchase[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

/** Huella del formato: se conserva para los datos antiguos y el catálogo. */
export function formatFingerprint(p: CatalogProduct): string {
  return [
    p.packaging,
    p.selling_method,
    p.size,
    p.size_format,
    p.approx_size,
    p.is_pack,
    p.pack_size,
    p.total_units,
    p.drained_weight,
    p.usable_qty,
    p.usable_unit,
    p.usable_basis,
  ].join('|')
}

export const purchaseKey = (listId: string, context: string, productId: string) =>
  `${listId}|${context}|${productId}`
export const equivalenceKey = (context: string, productId: string) => `${context}|${productId}`

/**
 * Una unidad de venta: envase = 1; granel = mínimo que permite la tienda.
 * El coste es el de esa cantidad, no una estimación de la receta.
 */
export function oneSaleUnit(p: CatalogProduct): { quantity: number; cost: number | null; price: number | null } {
  if (p.selling_method === 'granel') {
    const quantity = p.min_amount && p.min_amount > 0 ? p.min_amount : p.step && p.step > 0 ? p.step : 1
    const price = p.bulk_price ?? p.reference_price
    if (price === null) return { quantity, cost: null, price: null }
    const per = (p.size_format ?? p.reference_unit ?? '').toLowerCase()
    const cost = per === 'g' || per === 'ml' ? r3((quantity / 1000) * price) : r3(quantity * price)
    return { quantity, cost, price }
  }
  return { quantity: 1, cost: p.pack_price, price: p.pack_price }
}

export function purchaseFor(input: PurchaseInput): PurchaseResult {
  const lines = new Map<string, PurchaseLine>()
  const unassigned: Unassigned[] = []

  const add = (product: CatalogProduct, origin: PurchaseOrigin) => {
    const existing = lines.get(product.id)
    if (existing) {
      existing.origins.push(origin)
      return
    }
    const unit = oneSaleUnit(product)
    lines.set(product.id, {
      product,
      origins: [origin],
      quantity: unit.quantity,
      cost: unit.cost,
      price: unit.price,
      pricePending: unit.cost === null,
      granel: product.selling_method === 'granel',
    })
  }

  for (const need of input.needs) {
    const decision = input.decisions.get(need.ingredient.id) ?? NO_DECISION
    if (decision.excluded) continue
    if (need.ingredient.is_basic && !decision.wanted) continue
    const line = lineOf(need, decision)
    // Comprado o cubierto con «ya lo tengo»: no entra en la compra.
    if (!line.toBuy || line.bought) continue
    const productId = decision.product_id
    if (!productId) {
      unassigned.push({
        ingredientId: need.ingredient.id,
        ingredientName: need.ingredient.name,
        reason: 'Sin producto elegido',
      })
      continue
    }
    const product = input.products.get(productId)
    if (!product) {
      unassigned.push({
        ingredientId: need.ingredient.id,
        ingredientName: need.ingredient.name,
        reason: 'El producto ya no está en el catálogo',
      })
      continue
    }
    add(product, {
      ingredientId: need.ingredient.id,
      ingredientName: need.ingredient.name,
      sources: need.sources,
    })
  }

  for (const extra of input.extras ?? []) {
    add(extra.product, { ingredientId: `extra:${extra.id}`, ingredientName: extra.name, sources: [] })
  }

  const list = [...lines.values()]
  return {
    lines: list,
    unassigned,
    totalKnown: r3(list.reduce((n, l) => n + (l.cost ?? 0), 0)),
    pendingPriceCount: list.filter((l) => l.cost === null).length,
    priceDates: [...new Set(list.map((l) => l.product.price_date))].sort(),
  }
}
