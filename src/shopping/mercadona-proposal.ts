// Propuesta de carrito de Mercadona: un producto elegido = una unidad de venta.
// No usa cantidades de receta, equivalencias ni formatos importados. Funciones PURAS.
import type { CatalogProduct } from '../mercadona/adapter'
import { NO_DECISION, lineOf, type Decision, type Need } from './list'
import { oneSaleUnit, type ExtraPurchase } from './purchase'

export type MercadonaCartProduct = {
  id: string
  name?: string | null
  packaging?: string | null
  size?: number | null
  sizeFormat?: string | null
  price?: number | null
  published?: boolean
}

export type MercadonaCartLine = {
  product: MercadonaCartProduct
  quantity: number
  sources?: string[]
}

export type MercadonaCart = {
  id: string
  version: number
  lines: MercadonaCartLine[]
  summary?: { total?: number | null } | null
}

export type ProposalInput = {
  weekStart: string
  listId: string
  customerId: string
  context: string
  cart: MercadonaCart
  needs: Need[]
  decisions: Map<string, Decision>
  products: Map<string, CatalogProduct>
  /** Fichas actuales; si falta o no está publicada, el producto queda pendiente. */
  currentProducts: Map<string, CatalogProduct>
  extras?: ExtraPurchase[]
  boughtExtraIds?: Set<string>
  pendingExtras?: { name: string; reason: string }[]
}

export type ProposalItem = {
  productId: string
  name: string
  format: string
  requiredQty: number
  cartQty: number
  finalQty: number
  state: 'add' | 'increase' | 'covered' | 'pending'
  reason: string | null
  priceFrom: number | null
  priceTo: number | null
  priceChanged: boolean
}

export type ProposalPending = {
  ingredientId: string
  name: string
  reason: string
  pending: string
}

export type ProposalBought = {
  ingredientId: string
  name: string
  quantity: string
}

export type MercadonaProposal = {
  weekStart: string
  listId: string
  accountRef: string
  cartId: string
  version: number
  items: ProposalItem[]
  pending: ProposalPending[]
  bought: ProposalBought[]
  foreignLines: { productId: string; name: string; quantity: number }[]
  priceChanges: { productId: string; name: string; from: number; to: number }[]
  totalCurrent: number | null
  totalProposed: number | null
  partial: boolean
  counts: { add: number; increase: number; covered: number; pending: number }
  fingerprint: string
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

function fingerprint(value: unknown): string {
  const text = JSON.stringify(value)
  let a = 2166136261
  let b = 2166136261 ^ 0x9e3779b9
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a ^= c
    a = Math.imul(a, 16777619)
    b ^= c + i
    b = Math.imul(b, 16777619)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

const formatOf = (p: CatalogProduct) => {
  const size = p.size !== null && p.size_format !== null
    ? `${p.size.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false })} ${p.size_format}`
    : null
  return [p.packaging, size].filter(Boolean).join(' · ') || 'formato sin especificar'
}

const cartTotal = (cart: MercadonaCart): number | null => {
  const summary = cart.summary?.total
  if (typeof summary === 'number' && Number.isFinite(summary)) return summary
  let total = 0
  for (const line of cart.lines) {
    if (typeof line.product.price !== 'number' || !Number.isFinite(line.product.price)) return null
    total += line.product.price * line.quantity
  }
  return r3(total)
}

/**
 * Construye la propuesta. Cada producto se envía una sola vez con una unidad de venta;
 * si ya está en el carrito no se toca. Los productos al peso usan el mínimo de la tienda.
 */
export function buildMercadonaProposal(input: ProposalInput): MercadonaProposal {
  const cart = input.cart
  if (!cart?.id || !input.customerId || !input.listId || !input.weekStart) {
    throw new Error('Faltan datos para vincular la propuesta a la cuenta, la lista o el carrito.')
  }
  if (!Number.isInteger(cart.version)) throw new Error('El carrito no trae una versión utilizable.')

  const byCart = new Map(cart.lines.map((line) => [String(line.product.id), line]))
  const selected = new Map<string, { product: CatalogProduct; current: CatalogProduct; name: string }>()
  const pending: ProposalPending[] = []
  const bought: ProposalBought[] = []

  for (const need of input.needs) {
    const decision = input.decisions.get(need.ingredient.id) ?? NO_DECISION
    if (decision.excluded) continue
    if (need.ingredient.is_basic && !decision.wanted) continue
    if (decision.bought) {
      bought.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, quantity: '' })
      continue
    }
    const line = lineOf(need, decision)
    if (!line.toBuy) continue
    if (!decision.product_id) {
      pending.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, reason: 'Sin producto elegido', pending: '—' })
      continue
    }
    const imported = input.products.get(decision.product_id)
    if (!imported) {
      pending.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, reason: 'El producto ya no está en el catálogo', pending: '—' })
      continue
    }
    const current = input.currentProducts.get(decision.product_id)
    if (!current || current.published === false) {
      pending.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, reason: 'Mercadona ya no vende o no publica este producto', pending: '—' })
      continue
    }
    if (!selected.has(decision.product_id)) selected.set(decision.product_id, { product: imported, current, name: current.name })
  }

  for (const extra of input.extras ?? []) {
    if (input.boughtExtraIds?.has(extra.id)) continue
    const current = input.currentProducts.get(extra.product.id)
    if (!current || current.published === false) {
      pending.push({ ingredientId: `extra:${extra.id}`, name: extra.name, reason: 'Mercadona ya no vende o no publica este producto', pending: '—' })
      continue
    }
    if (!selected.has(extra.product.id)) {
      selected.set(extra.product.id, { product: extra.product, current, name: current.name })
    }
  }
  for (const extra of input.pendingExtras ?? []) {
    pending.push({ ingredientId: `extra:${extra.name}`, name: extra.name, reason: extra.reason, pending: '—' })
  }

  const items: ProposalItem[] = []
  const priceChanges: { productId: string; name: string; from: number; to: number }[] = []
  for (const [productId, entry] of selected) {
    const unit = oneSaleUnit(entry.current)
    const cartLine = byCart.get(productId)
    const cartQty = cartLine && Number.isFinite(cartLine.quantity) ? cartLine.quantity : 0
    const existing = cartQty > 0
    const state: ProposalItem['state'] = existing ? 'covered' : 'add'
    const priceFrom = cartLine?.product.price ?? null
    const priceTo = unit.price
    if (priceFrom !== null && priceTo !== null && priceFrom !== priceTo) {
      priceChanges.push({ productId, name: entry.name, from: priceFrom, to: priceTo })
    }
    items.push({
      productId,
      name: entry.name,
      format: formatOf(entry.current),
      requiredQty: unit.quantity,
      cartQty: Math.max(0, cartQty),
      finalQty: existing ? cartQty : unit.quantity,
      state,
      reason: null,
      priceFrom,
      priceTo,
      priceChanged: priceFrom !== null && priceTo !== null && priceFrom !== priceTo,
    })
  }

  const listedIds = new Set(items.map((item) => item.productId))
  const foreignLines = cart.lines
    .filter((line) => !listedIds.has(String(line.product.id)))
    .map((line) => ({
      productId: String(line.product.id),
      name: line.product.name?.trim() || String(line.product.id),
      quantity: line.quantity,
    }))

  let totalProposed = cartTotal(cart)
  let partial = pending.length > 0
  if (totalProposed !== null) {
    for (const item of items) {
      if (item.state !== 'add') continue
      if (item.priceTo === null || !Number.isFinite(item.priceTo)) {
        totalProposed = null
        partial = true
        break
      }
      totalProposed = r3(totalProposed + item.requiredQty * item.priceTo)
    }
  } else {
    partial = true
  }

  const counts = {
    add: items.filter((item) => item.state === 'add').length,
    increase: 0,
    covered: items.filter((item) => item.state === 'covered').length,
    pending: pending.length,
  }
  const accountRef = fingerprint({ customerId: input.customerId }).slice(0, 8)
  const hash = fingerprint({
    accountRef,
    customerId: input.customerId,
    cartId: cart.id,
    version: cart.version,
    listId: input.listId,
    weekStart: input.weekStart,
    needs: input.needs.map((need) => ({ id: need.ingredient.id, sources: need.sources, toTaste: need.toTaste })),
    decisions: input.needs.map((need) => [need.ingredient.id, input.decisions.get(need.ingredient.id) ?? NO_DECISION]),
    extras: (input.extras ?? []).map((extra) => ({ id: extra.id, product: extra.product.id })),
    cartLines: cart.lines.map((line) => ({ id: line.product.id, quantity: line.quantity, sources: line.sources ?? [] })),
    items,
    pending,
    bought,
  })

  return {
    weekStart: input.weekStart,
    listId: input.listId,
    accountRef,
    cartId: cart.id,
    version: cart.version,
    items,
    pending,
    bought,
    foreignLines,
    priceChanges,
    totalCurrent: cartTotal(cart),
    totalProposed,
    partial,
    counts,
    fingerprint: hash,
  }
}

export function proposalSummary(p: MercadonaProposal): string {
  return `${p.counts.add} añadir · ${p.counts.increase} aumentar · ${p.counts.covered} cubiertos · ${p.counts.pending} pendientes${p.partial ? ' · parcial' : ''}`
}

export type { PurchaseLine } from './purchase'
export { equivalenceKey, purchaseKey } from './purchase'
