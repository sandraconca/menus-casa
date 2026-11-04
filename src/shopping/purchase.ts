// Paso D1: de las necesidades de la lista a la compra (envases, peso y coste). Funciones PURAS,
// sin React ni Supabase. No modifica la interfaz ni el esquema.
//
// Decisiones de diseño:
//   - Se agrupa por producto ANTES de redondear; se conserva el origen de cada ingrediente.
//   - La cantidad manual futura se guarda por lista + contexto de catálogo + producto, no por ingrediente.
//   - Las equivalencias se guardan por producto + contexto + formato; nunca se inventa un peso por pieza.
//   - Necesario, ya tenéis, a comprar y coste se devuelven separados.
import type { CatalogProduct } from '../mercadona/adapter'
import type { Unit } from '../lib/recipes'
import { NO_DECISION, lineOf, type Amount, type Decision, type Need } from './list'
import { weekProductId } from './products'

export type BaseUnit = 'g' | 'ml' | 'ud'
export type PurchaseUnit = 'envases' | BaseUnit
export type Basis = CatalogProduct['usable_basis']

/** Equivalencia revisada, ligada al formato exacto del producto. */
export type Equivalence = { productId: string; context: string; format: string; pieceGrams: number }

/** Cantidad final editada a mano. `format` permite invalidarla si cambia el producto. */
export type ManualPurchase = { qty: number; unit: PurchaseUnit; format: string }

export type HaveInfo = { mode: 'nada' | 'parte' | 'todo'; qty: number | null; unit: Unit | null; all: boolean }

export type PurchaseOrigin = {
  ingredientId: string
  ingredientName: string
  needed: Amount[]
  have: HaveInfo
  pending: Amount[]
  sources: Need['sources']
}

/** Aportación manual de compra: ya es cantidad de compra, no cantidad de receta. */
export type ExtraPurchase = {
  id: string
  name: string
  section: string
  product: CatalogProduct
  qty: number
  unit: PurchaseUnit
  format: string
}

export type ExtraBreakdown = {
  id: string
  name: string
  qty: number
  unit: PurchaseUnit
  packages: number | null
  purchaseQty: number
  cost: number | null
  approximate: boolean
}

export type PurchaseLine = {
  product: CatalogProduct
  origins: PurchaseOrigin[]
  /** Unidad base de la compra: g, ml o ud. */
  unit: BaseUnit
  /** Pendiente convertido a la base del producto y sumado entre ingredientes. */
  pending: number
  /** Envases para formato fijo; null a granel o si no se puede calcular. */
  packages: number | null
  /** Cantidad comprada en la unidad base. null si hay que revisar. */
  purchaseQty: number | null
  leftover: number | null
  cost: number | null
  pricePending: boolean
  approximate: boolean
  basis: Basis
  manual: boolean
  status: 'auto' | 'manual' | 'review'
  reasons: string[]
  priceDate: string
  /** Parte calculada para las recetas, antes de las aportaciones manuales. */
  menu: { packages: number | null; purchaseQty: number | null; cost: number | null }
  /** Aportaciones manuales agrupadas en este producto. */
  extras: ExtraBreakdown[]
  extraPurchaseQty: number
  extraCost: number | null
}

export type Unassigned = { ingredientId: string; ingredientName: string; pending: Amount[]; reasons: string[] }

export type PurchaseResult = {
  lines: PurchaseLine[]
  /** Líneas sin producto o cuyo producto ya no está en el catálogo. */
  unassigned: Unassigned[]
  totalKnown: number
  /** Líneas con cantidad calculada pero sin precio conocido. */
  pendingPriceCount: number
  /** Líneas que necesitan revisión (equivalencia, formato, cantidad al gusto…). */
  reviewCount: number
  priceDates: string[]
}

export type PurchaseInput = {
  listId: string
  context: string
  needs: Need[]
  decisions: Map<string, Decision>
  products: Map<string, CatalogProduct>
  equivalences: Map<string, Equivalence>
  manual: Map<string, ManualPurchase>
  /** Productos añadidos a mano para esta lista. */
  extras?: ExtraPurchase[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000
const ceil = (n: number) => Math.ceil(n - 1e-9)

/** Huella del formato: si cambia, las equivalencias y cantidades manuales dejan de valer. */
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

export const purchaseKey = (listId: string, context: string, productId: string) => `${listId}|${context}|${productId}`
export const equivalenceKey = (context: string, productId: string) => `${context}|${productId}`

function baseUnit(p: CatalogProduct): BaseUnit | null {
  if (p.usable_unit) return p.usable_unit
  const f = (p.size_format ?? '').toLowerCase()
  if (f === 'kg' || f === 'g') return 'g'
  if (f === 'l' || f === 'ml') return 'ml'
  if (f === 'ud') return 'ud'
  return null
}

function sizeToBase(value: number | null | undefined, format: string | null, unit: BaseUnit): number | null {
  if (value === null || value === undefined) return null
  switch ((format ?? '').toLowerCase()) {
    case 'kg':
      return unit === 'g' ? r3(value * 1000) : null
    case 'l':
      return unit === 'ml' ? r3(value * 1000) : null
    case 'g':
      return unit === 'g' ? value : null
    case 'ml':
      return unit === 'ml' ? value : null
    case 'ud':
      return unit === 'ud' ? value : null
    default:
      return null
  }
}

type Converted = { qty: number; unit: BaseUnit; approximate: boolean; basis: Basis } | { error: string }

function convert(amount: Amount, p: CatalogProduct, eq: Equivalence | undefined): Converted {
  const base = baseUnit(p)
  if (!base) return { error: 'No se sabe en qué unidad se aprovecha el producto' }
  if (p.selling_method === 'envase' && (p.usable_qty === null || p.usable_qty <= 0)) {
    return { error: 'El envase no dice cuánto se aprovecha' }
  }
  const approximate = p.approx_size || p.usable_basis === 'aproximado'
  if (amount.unit === base) return { qty: amount.quantity, unit: base, approximate, basis: p.usable_basis }

  const validEq =
    eq !== undefined &&
    eq.productId === p.id &&
    eq.context === p.context &&
    eq.format === formatFingerprint(p) &&
    eq.pieceGrams > 0

  if (amount.unit === 'ud' && (base === 'g' || base === 'ml')) {
    if (!validEq) return { error: 'Falta la equivalencia revisada 1 ud ≈ X g para este producto' }
    return { qty: r3(amount.quantity * eq.pieceGrams), unit: base, approximate: true, basis: p.usable_basis }
  }
  if ((amount.unit === 'g' || amount.unit === 'ml') && base === 'ud') {
    if (!validEq) return { error: 'Falta la equivalencia revisada X g ≈ 1 ud para este producto' }
    return { qty: r3(amount.quantity / eq.pieceGrams), unit: base, approximate: true, basis: p.usable_basis }
  }
  return { error: `No se puede pasar ${amount.unit} a ${base} sin una equivalencia revisada` }
}

type Group = {
  product: CatalogProduct
  unit: BaseUnit | null
  pending: number
  approximate: boolean
  basis: Basis
  /** Hay una cantidad o unidad que no se puede calcular con seguridad: no se da una cifra falsa. */
  blocked: boolean
  reasons: string[]
  origins: PurchaseOrigin[]
  extras: ExtraBreakdown[]
  extraBase: number
  extraPackages: number
  extraCost: number | null
}

type Numbers = { packages: number | null; purchaseQty: number | null; leftover: number | null; cost: number | null; approximate: boolean }

function granelCost(p: CatalogProduct, qty: number, unit: BaseUnit): number | null {
  const price = p.bulk_price ?? p.reference_price
  if (price === null) return null
  const per = (p.size_format ?? p.reference_unit ?? '').toLowerCase()
  if (unit === 'g' && per === 'kg') return r3((qty / 1000) * price)
  if (unit === 'ml' && per === 'l') return r3((qty / 1000) * price)
  if (unit === 'g' && per === 'g') return r3(qty * price)
  if (unit === 'ml' && per === 'ml') return r3(qty * price)
  if (unit === 'ud' && per === 'ud') return r3(qty * price)
  return null
}

function autoNumbers(g: Group): { ok: true; numbers: Numbers } | { ok: false; error: string } {
  const p = g.product
  if (!g.unit) return { ok: false, error: 'No se puede calcular la unidad de compra' }

  if (p.selling_method === 'granel') {
    const step = sizeToBase(p.step, p.size_format, g.unit)
    if (!step || step <= 0) return { ok: false, error: 'No se sabe el paso de venta a granel' }
    const min = sizeToBase(p.min_amount, p.size_format, g.unit) ?? 0
    const units = g.pending > 0 ? ceil(g.pending / step) : 0
    const purchaseQty = g.pending > 0 ? r3(Math.max(min, units * step)) : 0
    return {
      ok: true,
      numbers: {
        packages: null,
        purchaseQty,
        leftover: r3(purchaseQty - g.pending),
        cost: granelCost(p, purchaseQty, g.unit),
        approximate: true,
      },
    }
  }

  if (p.usable_qty === null || p.usable_qty <= 0) return { ok: false, error: 'El envase no dice cuánto se aprovecha' }
  const packages = g.pending > 0 ? ceil(g.pending / p.usable_qty) : 0
  const purchaseQty = r3(packages * p.usable_qty)
  return {
    ok: true,
    numbers: {
      packages,
      purchaseQty,
      leftover: r3(purchaseQty - g.pending),
      cost: p.pack_price === null ? null : r3(packages * p.pack_price),
      approximate: p.approx_size || p.usable_basis === 'aproximado' || g.approximate,
    },
  }
}

function manualNumbers(g: Group, m: ManualPurchase): { ok: true; numbers: Numbers } | { ok: false; error: string } {
  const p = g.product
  if (!(m.qty > 0)) return { ok: false, error: 'La cantidad de compra debe ser mayor que cero' }

  if (m.unit === 'envases') {
    if (!Number.isInteger(m.qty)) return { ok: false, error: 'Los envases tienen que ser un número entero' }
    if (p.selling_method !== 'envase' || p.usable_qty === null || p.usable_qty <= 0) {
      return { ok: false, error: 'Este producto no se compra por envases' }
    }
    const purchaseQty = r3(m.qty * p.usable_qty)
    return {
      ok: true,
      numbers: {
        packages: m.qty,
        purchaseQty,
        leftover: r3(purchaseQty - g.pending),
        cost: p.pack_price === null ? null : r3(m.qty * p.pack_price),
        approximate: p.approx_size || p.usable_basis === 'aproximado' || g.approximate,
      },
    }
  }

  if (p.selling_method === 'granel' && m.unit === g.unit) {
    return {
      ok: true,
      numbers: {
        packages: null,
        purchaseQty: m.qty,
        leftover: r3(m.qty - g.pending),
        cost: granelCost(p, m.qty, m.unit),
        approximate: true,
      },
    }
  }
  return { ok: false, error: 'La cantidad manual no encaja con la forma de venta del producto' }
}

type ExtraNumbers =
  | { ok: true; base: number; packages: number; cost: number | null; approximate: boolean; item: ExtraBreakdown }
  | { ok: false; error: string }

function extraNumbers(p: CatalogProduct, qty: number, unit: PurchaseUnit): ExtraNumbers {
  if (!(qty > 0)) return { ok: false, error: 'La cantidad añadida debe ser mayor que cero' }
  const base = baseUnit(p)
  if (!base) return { ok: false, error: 'No se sabe en qué unidad se compra el producto' }

  if (p.selling_method === 'granel') {
    if (unit !== base) return { ok: false, error: `A granel, la cantidad se indica en ${base}` }
    const step = sizeToBase(p.step, p.size_format, base)
    const min = sizeToBase(p.min_amount, p.size_format, base) ?? 0
    const purchaseQty = step && step > 0 ? r3(Math.max(min, ceil(qty / step) * step)) : qty
    const cost = granelCost(p, purchaseQty, base)
    return {
      ok: true,
      base: purchaseQty,
      packages: 0,
      cost,
      approximate: true,
      item: { id: '', name: p.name, qty, unit, packages: null, purchaseQty, cost, approximate: true },
    }
  }

  if (unit !== 'envases') return { ok: false, error: 'Para un envase fijo, la cantidad se indica en envases' }
  if (!Number.isInteger(qty)) return { ok: false, error: 'Los envases tienen que ser un número entero' }
  if (p.usable_qty === null || p.usable_qty <= 0) return { ok: false, error: 'El envase no dice cuánto se aprovecha' }
  const purchaseQty = r3(qty * p.usable_qty)
  return {
    ok: true,
    base: purchaseQty,
    packages: qty,
    cost: p.pack_price === null ? null : r3(qty * p.pack_price),
    approximate: p.approx_size || p.usable_basis === 'aproximado',
    item: {
      id: '',
      name: p.name,
      qty,
      unit,
      packages: qty,
      purchaseQty,
      cost: p.pack_price === null ? null : r3(qty * p.pack_price),
      approximate: p.approx_size || p.usable_basis === 'aproximado',
    },
  }
}

function lineOfGroup(g: Group, input: PurchaseInput): PurchaseLine {
  const reasons = [...g.reasons]
  let review = g.blocked
  let manual = false
  let menuNumbers: Numbers | null = null

  if (g.origins.length === 0) {
    // Solo hay aportación manual: no hay menú que redondear. Si el extra está bloqueado, no se
    // presenta un cero engañoso.
    menuNumbers = g.blocked ? null : { packages: 0, purchaseQty: 0, leftover: 0, cost: 0, approximate: false }
  } else if (!g.blocked) {
    const auto = autoNumbers(g)
    if (!auto.ok) {
      review = true
      reasons.push(auto.error)
    } else menuNumbers = auto.numbers
  }

  if (g.origins.length > 0 && menuNumbers) {
    const m = input.manual.get(purchaseKey(input.listId, input.context, g.product.id))
    if (m) {
      if (m.format !== formatFingerprint(g.product)) {
        review = true
        reasons.push('El formato del producto cambió; se vuelve al cálculo automático')
      } else {
        const mm = manualNumbers(g, m)
        if (!mm.ok) {
          review = true
          reasons.push(mm.error)
        } else {
          menuNumbers = mm.numbers
          manual = true
          if (menuNumbers.purchaseQty !== null && menuNumbers.purchaseQty < g.pending) {
            reasons.push('Compráis menos de lo necesario')
          }
        }
      }
    }
  }

  let numbers: Numbers | null = null
  if (menuNumbers) {
    if (g.product.selling_method === 'granel') {
      const qty = r3((menuNumbers.purchaseQty ?? 0) + g.extraBase)
      numbers = {
        packages: null,
        purchaseQty: qty,
        leftover: r3(qty - g.pending - g.extraBase),
        cost: granelCost(g.product, qty, g.unit ?? 'g'),
        approximate: true,
      }
    } else if (g.product.usable_qty !== null && g.product.usable_qty > 0) {
      const packages = (menuNumbers.packages ?? 0) + g.extraPackages
      const purchaseQty = r3(packages * g.product.usable_qty)
      numbers = {
        packages,
        purchaseQty,
        leftover: r3(purchaseQty - g.pending - g.extraBase),
        cost: g.product.pack_price === null ? null : r3(packages * g.product.pack_price),
        approximate: menuNumbers.approximate || g.extras.some((e) => e.approximate),
      }
    } else {
      review = true
      reasons.push('El envase no dice cuánto se aprovecha')
    }
  }
  if (!numbers) review = true

  const status: PurchaseLine['status'] = review ? 'review' : manual ? 'manual' : 'auto'
  return {
    product: g.product,
    origins: g.origins,
    unit: g.unit ?? 'g',
    pending: g.pending,
    packages: numbers?.packages ?? null,
    purchaseQty: numbers?.purchaseQty ?? null,
    leftover: numbers?.leftover ?? null,
    cost: numbers?.cost ?? null,
    pricePending: numbers === null || numbers.cost === null,
    approximate: numbers?.approximate ?? false,
    basis: g.basis,
    manual,
    status,
    reasons: [...new Set(reasons)],
    priceDate: g.product.price_date,
    menu: { packages: menuNumbers?.packages ?? null, purchaseQty: menuNumbers?.purchaseQty ?? null, cost: menuNumbers?.cost ?? null },
    extras: g.extras,
    extraPurchaseQty: g.extraBase,
    extraCost: g.extraCost,
  }
}

export function purchaseFor(input: PurchaseInput): PurchaseResult {
  const groups = new Map<string, Group>()
  const unassigned: Unassigned[] = []

  for (const need of input.needs) {
    const decision = input.decisions.get(need.ingredient.id) ?? NO_DECISION
    // Solo se compra lo que está en la lista: ni lo quitado ni los básicos que nadie ha pedido.
    if (decision.excluded) continue
    if (need.ingredient.is_basic && !decision.wanted) continue
    const productId = weekProductId(decision)
    const line = lineOf(need, decision)
    if (!line.toBuy) continue

    if (!productId) {
      unassigned.push({ ingredientId: need.ingredient.id, ingredientName: need.ingredient.name, pending: line.pending, reasons: ['Sin producto elegido'] })
      continue
    }
    const product = input.products.get(productId)
    if (!product) {
      unassigned.push({ ingredientId: need.ingredient.id, ingredientName: need.ingredient.name, pending: line.pending, reasons: ['El producto ya no está en el catálogo'] })
      continue
    }

    let g = groups.get(productId)
    if (!g) {
      g = {
        product,
        unit: null,
        pending: 0,
        approximate: false,
        basis: product.usable_basis,
        blocked: false,
        reasons: [],
        origins: [],
        extras: [],
        extraBase: 0,
        extraPackages: 0,
        extraCost: 0,
      }
      groups.set(productId, g)
    }
    g.origins.push({
      ingredientId: need.ingredient.id,
      ingredientName: need.ingredient.name,
      needed: need.amounts,
      have: { mode: line.have, qty: decision.have_qty, unit: decision.have_unit, all: decision.have_all },
      pending: line.pending,
      sources: need.sources,
    })
    if (product.context !== input.context) {
      g.blocked = true
      g.reasons.push('El producto es de otro contexto de catálogo')
    }
    if (need.toTaste) {
      g.blocked = true
      g.reasons.push('Cantidad al gusto: hay que revisarla')
    }

    for (const amount of line.pending) {
      const c = convert(amount, product, input.equivalences.get(equivalenceKey(input.context, productId)))
      if ('error' in c) {
        g.blocked = true
        g.reasons.push(c.error)
        continue
      }
      if (g.unit && g.unit !== c.unit) {
        g.blocked = true
        g.reasons.push('Unidades incompatibles en el mismo producto')
        continue
      }
      g.unit = c.unit
      g.pending = r3(g.pending + c.qty)
      g.approximate ||= c.approximate
      g.basis ||= c.basis
    }
  }

  for (const extra of input.extras ?? []) {
    const product = extra.product
    let g = groups.get(product.id)
    if (!g) {
      g = {
        product,
        unit: null,
        pending: 0,
        approximate: false,
        basis: product.usable_basis,
        blocked: false,
        reasons: [],
        origins: [],
        extras: [],
        extraBase: 0,
        extraPackages: 0,
        extraCost: 0,
      }
      groups.set(product.id, g)
    }
    if (product.context !== input.context) {
      g.blocked = true
      g.reasons.push('El producto añadido es de otro contexto de catálogo')
    }
    if (extra.format !== formatFingerprint(product)) {
      g.blocked = true
      g.reasons.push('El formato del producto añadido cambió; revisad la cantidad')
      continue
    }
    const n = extraNumbers(product, extra.qty, extra.unit)
    if (!n.ok) {
      g.blocked = true
      g.reasons.push(n.error)
      continue
    }
    const base = baseUnit(product)
    if (base && g.unit && g.unit !== base) {
      g.blocked = true
      g.reasons.push('Unidades incompatibles en el mismo producto')
      continue
    }
    if (base) g.unit = base
    g.extraBase = r3(g.extraBase + n.base)
    g.extraPackages += n.packages
    g.extraCost = g.extraCost === null || n.cost === null ? null : r3(g.extraCost + n.cost)
    g.extras.push({ ...n.item, id: extra.id, name: extra.name })
  }

  const lines = [...groups.values()].map((g) => lineOfGroup(g, input))
  const totalKnown = r3(lines.reduce((n, l) => n + (l.cost ?? 0), 0))
  return {
    lines,
    unassigned,
    totalKnown,
    pendingPriceCount: lines.filter((l) => l.purchaseQty !== null && l.cost === null).length,
    reviewCount: lines.filter((l) => l.status === 'review').length,
    priceDates: [...new Set(lines.map((l) => l.priceDate))].sort(),
  }
}
