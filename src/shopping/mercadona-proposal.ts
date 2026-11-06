// Propuesta de carrito de Mercadona a partir de la compra pendiente de Gordi's.
// Funciones PURAS: no React, no Supabase, no Mercadona. La comparación se apoya en purchaseFor;
// no vuelve a interpretar textos de la pantalla ni crea una segunda lógica de compra.
import type { CatalogProduct } from '../mercadona/adapter'
import { NO_DECISION, lineOf, type Decision, type Need } from './list'
import {
  formatFingerprint,
  purchaseFor,
  type Equivalence,
  type ExtraPurchase,
  type ManualPurchase,
  type PurchaseLine,
  type PurchaseResult,
} from './purchase'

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
  /** Huella de formato, si se conoce. */
  format?: string
}

export type MercadonaCart = {
  id: string
  version: number
  lines: MercadonaCartLine[]
  summary?: { total?: number | null } | null
}

export type ProposalInput = {
  /** Semana y lista que identifican el contenido de Gordi's. */
  weekStart: string
  listId: string
  customerId: string
  context: string
  cart: MercadonaCart
  needs: Need[]
  decisions: Map<string, Decision>
  /** Productos importados en el snapshot; sirven para calcular la compra. */
  products: Map<string, CatalogProduct>
  /** Fichas actuales consultadas a Mercadona; obligatorias para validar precio/formato. */
  currentProducts: Map<string, CatalogProduct>
  manual: Map<string, ManualPurchase>
  equivalences: Map<string, Equivalence>
  extras?: ExtraPurchase[]
  /** Extras ya comprados en Gordi's: no deben volver a proponerse. */
  boughtExtraIds?: Set<string>
  /** Extras de texto o sin producto: no se pueden comparar, pero deben verse. */
  pendingExtras?: { name: string; reason: string }[]
}

export type ProposalItem = {
  productId: string
  name: string
  format: string
  requiredQty: number | null
  cartQty: number
  finalQty: number | null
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

/** Huella estable de 16 hex; no es una firma criptográfica, sirve para invalidar propuestas. */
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

const quantityText = (amounts: { unit: string; quantity: number }[]) =>
  amounts.length ? amounts.map((a) => `${a.quantity} ${a.unit}`).join(' + ') : 'cantidad no disponible'

const formatOf = (p: CatalogProduct) => {
  const parts = [p.packaging, p.size !== null && p.size_format !== null ? `${p.size} ${p.size_format}` : null].filter(Boolean)
  return parts.join(' · ') || 'formato sin especificar'
}

const cartProductName = (line: MercadonaCartLine) => line.product.name?.trim() || line.product.id

function activeNeeds(input: ProposalInput): { needs: Need[]; decisions: Map<string, Decision>; bought: ProposalBought[] } {
  const out: Need[] = []
  const bought: ProposalBought[] = []
  const decisions = new Map(input.decisions)
  for (const need of input.needs) {
    const decision = decisions.get(need.ingredient.id) ?? NO_DECISION
    if (decision.excluded) continue
    if (need.ingredient.is_basic && !decision.wanted) continue
    const line = lineOf(need, decision)
    if (!decision.bought) {
      out.push(need)
      continue
    }
    // Ya estaba comprado y el menú no ha crecido: no queda nada.
    if (!line.boughtStale) {
      bought.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, quantity: quantityText(line.pending) })
      continue
    }
    // Creció después de marcarlo: solo proponemos la diferencia sobre lo que ya se compró.
    // No se reutiliza el texto de la pantalla; se parte de la cantidad pendiente y de la
    // instantánea que guardó «en el carrito».
    const coveredAmounts =
      decision.bought_amounts && decision.bought_amounts.length > 0
        ? decision.bought_amounts
        : line.single && decision.bought_qty !== null
          ? [{ unit: line.single.unit, quantity: decision.bought_qty }]
          : []
    const remaining = line.pending
      .map((amount) => {
        const covered = coveredAmounts.filter((b) => b.unit === amount.unit).reduce((n, b) => n + b.quantity, 0)
        return { unit: amount.unit, quantity: Math.max(0, Math.round((amount.quantity - covered) * 1000) / 1000) }
      })
      .filter((amount) => amount.quantity > 0)
    if (remaining.length === 0) {
      bought.push({ ingredientId: need.ingredient.id, name: need.ingredient.name, quantity: quantityText(line.pending) })
      continue
    }
    // La copia evita que lineOf vuelva a considerar esta necesidad como comprada al pasarla a
    // purchaseFor; el cálculo de envases sigue siendo el de purchaseFor.
    out.push({ ...need, amounts: remaining, toTaste: false })
    decisions.set(need.ingredient.id, {
      ...decision,
      bought: false,
      bought_qty: null,
      bought_amounts: null,
    })
  }
  return { needs: out, decisions, bought }
}

function cartTotal(cart: MercadonaCart, lines: MercadonaCartLine[]): number | null {
  const summary = cart.summary?.total
  if (typeof summary === 'number' && Number.isFinite(summary)) return summary
  let total = 0
  for (const line of lines) {
    if (typeof line.product.price !== 'number' || !Number.isFinite(line.product.price)) return null
    total += line.product.price * line.quantity
  }
  return r3(total)
}

/**
 * Construye la propuesta. Devuelve también una huella que incluye cuenta, carrito,
 * versión, contenido de Gordi's y líneas del carrito: cualquier cambio invalida la vista previa.
 */
export function buildMercadonaProposal(input: ProposalInput): MercadonaProposal {
  const cart = input.cart
  if (!cart?.id || !input.customerId || !input.listId || !input.weekStart) {
    throw new Error('Faltan datos para vincular la propuesta a la cuenta, la lista o el carrito.')
  }
  if (!Number.isInteger(cart.version)) throw new Error('El carrito no trae una versión utilizable.')
  const active = activeNeeds(input)
  const extras = (input.extras ?? []).filter((extra) => !input.boughtExtraIds?.has(extra.id))
  const purchase: PurchaseResult = purchaseFor({
    listId: input.listId,
    context: input.context,
    needs: active.needs,
    products: input.products,
    decisions: active.decisions,
    manual: input.manual,
    equivalences: input.equivalences,
    extras,
  })
  const byCart = new Map(cart.lines.map((line) => [String(line.product.id), line]))
  const items: ProposalItem[] = []
  const pending: ProposalPending[] = (input.pendingExtras ?? []).map((extra) => ({
    ingredientId: `extra:${extra.name}`,
    name: extra.name,
    reason: extra.reason,
    pending: '—',
  }))
  const priceChanges: { productId: string; name: string; from: number; to: number }[] = []

  for (const line of purchase.lines) {
    const productId = String(line.product.id)
    const current = input.currentProducts.get(productId)
    const cartLine = byCart.get(productId)
    const cartQty = cartLine && Number.isFinite(cartLine.quantity) ? cartLine.quantity : 0
    const formatMismatch = Boolean(
      current && cartLine?.format && cartLine.format !== formatFingerprint(current),
    )
    const formatChanged = Boolean(current && formatFingerprint(current) !== formatFingerprint(line.product))
    const currentName = current?.name ?? line.product.name
    const currentFormat = current ? formatOf(current) : formatOf(line.product)
    const currentPrice = current?.pack_price ?? null
    const pendingReason =
      !current
        ? 'no se pudo consultar la ficha actual de Mercadona'
        : current.published === false
          ? 'producto no disponible en la ficha actual'
          : formatChanged
            ? 'el formato actual no coincide con el importado'
            : line.status === 'review'
              ? line.reasons.join('; ') || 'producto pendiente de revisión'
              : line.packages === null || line.purchaseQty === null
                ? 'no se puede convertir la cantidad a unidades de venta'
                : !Number.isInteger(line.packages)
                  ? 'cantidad de envases no entera'
                  : !Number.isInteger(cartQty)
                    ? 'cantidad del carrito no entera'
                    : formatMismatch
                      ? 'el formato del carrito no coincide con la ficha actual'
                      : null

    if (pendingReason) {
      pending.push({
        ingredientId: line.origins[0]?.ingredientId ?? productId,
        name: currentName,
        reason: pendingReason,
        pending: line.purchaseQty === null ? '—' : `${line.purchaseQty} ${line.unit}`,
      })
      items.push({
        productId,
        name: currentName,
        format: currentFormat,
        requiredQty: line.packages,
        cartQty: Math.max(0, cartQty),
        finalQty: null,
        state: 'pending',
        reason: pendingReason,
        priceFrom: cartLine?.product.price ?? null,
        priceTo: currentPrice,
        priceChanged: false,
      })
      continue
    }

    const required = line.packages as number
    const finalQty = Math.max(required, cartQty)
    const state = required > cartQty ? (cartQty === 0 ? 'add' : 'increase') : 'covered'
    const priceFrom = cartLine?.product.price ?? null
    const priceTo = currentPrice
    const priceChanged = priceFrom !== null && priceTo !== null && priceFrom !== priceTo
    if (priceChanged && priceFrom !== null && priceTo !== null) {
      priceChanges.push({ productId, name: currentName, from: priceFrom, to: priceTo })
    }
    items.push({
      productId,
      name: currentName,
      format: currentFormat,
      requiredQty: required,
      cartQty: Math.max(0, cartQty),
      finalQty,
      state,
      reason: null,
      priceFrom,
      priceTo,
      priceChanged,
    })
  }

  for (const un of purchase.unassigned) {
    pending.push({
      ingredientId: un.ingredientId,
      name: un.ingredientName,
      reason: un.reasons.join('; '),
      pending: quantityText(un.pending),
    })
  }

  const listedIds = new Set(items.map((item) => item.productId))
  const foreignLines = cart.lines
    .filter((line) => !listedIds.has(String(line.product.id)))
    .map((line) => ({
      productId: String(line.product.id),
      name: cartProductName(line),
      quantity: line.quantity,
    }))

  let totalProposed = cartTotal(cart, cart.lines)
  let partial = pending.length > 0
  if (totalProposed !== null) {
    for (const item of items) {
      if (item.state !== 'add' && item.state !== 'increase') continue
      const price = item.priceTo
      if (price === null || !Number.isFinite(price) || item.finalQty === null) {
        totalProposed = null
        partial = true
        break
      }
      totalProposed = r3(totalProposed + (item.finalQty - item.cartQty) * price)
    }
  } else {
    partial = true
  }

  const counts = {
    add: items.filter((item) => item.state === 'add').length,
    increase: items.filter((item) => item.state === 'increase').length,
    covered: items.filter((item) => item.state === 'covered').length,
    pending: pending.length,
  }
  const relevantDecision = input.needs.map((need) => [need.ingredient.id, input.decisions.get(need.ingredient.id) ?? NO_DECISION])
  const accountRef = fingerprint({ customerId: input.customerId }).slice(0, 8)
  const hash = fingerprint({
    accountRef,
    customerId: input.customerId,
    cartId: cart.id,
    version: cart.version,
    listId: input.listId,
    weekStart: input.weekStart,
    activeNeeds: active.needs.map((need) => ({
      id: need.ingredient.id,
      amounts: need.amounts,
      sources: need.sources,
      toTaste: need.toTaste,
    })),
    decisions: relevantDecision,
    extras: extras.map((extra) => ({ id: extra.id, product: extra.product.id, qty: extra.qty, unit: extra.unit, format: extra.format })),
    manual: [...input.manual.entries()],
    equivalences: [...input.equivalences.values()],
    cartLines: cart.lines.map((line) => ({
      id: line.product.id,
      quantity: line.quantity,
      sources: line.sources ?? [],
      format: line.format ?? null,
    })),
    items,
    pending,
    bought: active.bought,
  })

  return {
    weekStart: input.weekStart,
    listId: input.listId,
    accountRef,
    cartId: cart.id,
    version: cart.version,
    items,
    pending,
    bought: active.bought,
    foreignLines,
    priceChanges,
    totalCurrent: cartTotal(cart, cart.lines),
    totalProposed,
    partial,
    counts,
    fingerprint: hash,
  }
}

/** Línea de compra pendiente, útil para depurar sin imprimir el carrito completo. */
export function proposalSummary(p: MercadonaProposal): string {
  return `${p.counts.add} añadir · ${p.counts.increase} aumentar · ${p.counts.covered} cubiertos · ${p.counts.pending} pendientes${p.partial ? ' · parcial' : ''}`
}

export type { PurchaseLine }
export { equivalenceKey, purchaseKey } from './purchase'
