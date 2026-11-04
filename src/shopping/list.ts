// Lista de la compra sin catálogo (paso B): qué pide el menú de la semana y qué falta por comprar.
// Funciones PURAS (sin React ni Supabase), con tests en list.test.ts. La necesidad se recalcula siempre
// desde el menú y las recetas; lo guardado son solo las decisiones (Decision) y lo añadido a mano.
import type { Meal, Slot } from '../generator'
import type { Dish } from '../lib/catalog'
import { formatQuantity, type DishIngredient, type Ingredient, type Section, SECTIONS, type Unit } from '../lib/recipes'
import type { ProductState } from './products'

export type DishInfo = Pick<Dish, 'id' | 'name' | 'servings_base' | 'ingredients_status'>
export type Amount = { unit: Unit; quantity: number }
/** De dónde sale cada parte: un plato (o acompañamiento) de un hueco, ya escalado a los comensales. */
export type Source = { date: string; meal: Meal; dishName: string; quantity: number | null; unit: Unit | null }
export type Need = {
  ingredient: Ingredient
  /** Una cantidad por unidad: g, ml y ud no se suman entre sí. */
  amounts: Amount[]
  /** Alguna parte sin cantidad («al gusto»): nunca cuenta como cero. */
  toTaste: boolean
  sources: Source[]
}

const r3 = (n: number) => Math.round(n * 1000) / 1000
const MEAL_ORDER: Record<Meal, number> = { comida: 0, cena: 1 }

/** Huecos que cuentan: planificados con plato (también los pasados o bloqueados), en orden. */
function plannedSlots(slots: Slot[]): Slot[] {
  return slots
    .filter((s) => s.status === 'planificado' && s.dishId)
    .sort((a, b) => a.date.localeCompare(b.date) || MEAL_ORDER[a.meal] - MEAL_ORDER[b.meal])
}

/** Platos (y acompañamientos) de cada hueco planificado; un plato repetido cuenta cada vez. */
function slotDishes(slots: Slot[], dishes: Map<string, DishInfo>): { slot: Slot; dish: DishInfo }[] {
  return plannedSlots(slots).flatMap((slot) =>
    [slot.dishId, slot.sideDishId].flatMap((id) => {
      const dish = id ? dishes.get(id) : undefined
      return dish ? [{ slot, dish }] : []
    }),
  )
}

/** Lo que pide el menú, por ingrediente: cantidad_receta × comensales / raciones_base, sumado por unidad. */
export function weekNeeds(
  slots: Slot[],
  dishes: Map<string, DishInfo>,
  links: DishIngredient[],
  ingredients: Map<string, Ingredient>,
  diners: number,
): Need[] {
  const byDish = new Map<string, DishIngredient[]>()
  for (const l of links) byDish.set(l.dish_id, [...(byDish.get(l.dish_id) ?? []), l])

  const needs = new Map<string, Need>()
  for (const { slot, dish } of slotDishes(slots, dishes)) {
    const scale = diners / dish.servings_base
    for (const l of byDish.get(dish.id) ?? []) {
      const ingredient = ingredients.get(l.ingredient_id)
      if (!ingredient) continue
      const need = needs.get(ingredient.id) ?? { ingredient, amounts: [], toTaste: false, sources: [] }
      needs.set(ingredient.id, need)
      const quantity = l.quantity === null || l.unit === null ? null : r3(l.quantity * scale)
      need.sources.push({ date: slot.date, meal: slot.meal, dishName: dish.name, quantity, unit: quantity === null ? null : l.unit })
      if (quantity === null) {
        need.toTaste = true
        continue
      }
      const same = need.amounts.find((a) => a.unit === l.unit)
      if (same) same.quantity = r3(same.quantity + quantity)
      else need.amounts.push({ unit: l.unit!, quantity })
    }
  }
  return [...needs.values()].sort((a, b) => a.ingredient.name.localeCompare(b.ingredient.name, 'es'))
}

/** Avisos de la semana: platos sin ingredientes y platos con la receta por revisar (cada uno una vez). */
export function weekIssues(slots: Slot[], dishes: Map<string, DishInfo>, links: DishIngredient[]) {
  const withLinks = new Set(links.map((l) => l.dish_id))
  const seen = new Map<string, DishInfo>()
  for (const { dish } of slotDishes(slots, dishes)) seen.set(dish.id, dish)
  const all = [...seen.values()]
  return {
    dishCount: plannedSlots(slots).length,
    noIngredients: all.filter((d) => !withLinks.has(d.id)),
    pendingReview: all.filter((d) => withLinks.has(d.id) && d.ingredients_status === 'pendiente'),
  }
}

// ── Decisiones guardadas ────────────────────────────────────────────────────────────────────────

export type Decision = {
  have_qty: number | null
  have_unit: Unit | null
  have_all: boolean
  /** Lo que cubrió «Tengo todo», por unidad. Si el menú pide más, la diferencia vuelve a faltar. */
  have_amounts: Amount[] | null
  bought: boolean
  bought_qty: number | null
  /** Lo que faltaba al marcar «en el carro», por unidad (también con varias unidades). */
  bought_amounts: Amount[] | null
  excluded: boolean
  wanted: boolean
  /** Producto de Mercadona de esta semana (src/shopping/products.ts). */
  product_id: string | null
  product_state: ProductState | null
}

export const NO_DECISION: Decision = {
  have_qty: null,
  have_unit: null,
  have_all: false,
  have_amounts: null,
  bought: false,
  bought_qty: null,
  bought_amounts: null,
  excluded: false,
  wanted: false,
  product_id: null,
  product_state: null,
}

export type HaveMode = 'nada' | 'parte' | 'todo'

export type Line = {
  need: Need
  decision: Decision
  /** La única cantidad medible, si la hay (solo entonces se puede decir «una parte»). */
  single: Amount | null
  have: HaveMode
  /** Lo que falta por comprar (pendiente = máx(0, necesario − ya tengo)). */
  pending: Amount[]
  /** Hay algo que comprar o que comprobar («al gusto»). */
  toBuy: boolean
  bought: boolean
  /** Estaba en el carro, pero el menú ahora pide más de lo que faltaba al cogerlo. */
  boughtStale: boolean
}

const amountSum = (amounts: Amount[], unit: Unit) => r3(amounts.filter((a) => a.unit === unit).reduce((n, a) => n + a.quantity, 0))

export function lineOf(need: Need, decision: Decision = NO_DECISION): Line {
  const single = need.amounts.length === 1 && !need.toTaste ? need.amounts[0] : null
  let have: HaveMode = 'nada'
  let pending = need.amounts
  const snapshot = decision.have_amounts && decision.have_amounts.length > 0 ? decision.have_amounts : null

  if (snapshot) {
    // Se descuenta por unidad: una unidad nueva que no estaba en «Todo» vuelve a quedar pendiente.
    let anyCovered = false
    pending = need.amounts
      .map((a) => {
        const covered = amountSum(snapshot, a.unit)
        if (covered > 0) anyCovered = true
        return { unit: a.unit, quantity: r3(Math.max(0, a.quantity - covered)) }
      })
      .filter((a) => a.quantity > 0)
    have = pending.length === 0 ? 'todo' : anyCovered ? 'parte' : 'nada'
  } else if (decision.have_all) {
    pending = []
    have = 'todo'
  } else if (single && decision.have_qty !== null && decision.have_unit === single.unit) {
    const left = r3(Math.max(0, single.quantity - decision.have_qty))
    pending = left > 0 ? [{ unit: single.unit, quantity: left }] : []
    have = left === 0 ? 'todo' : decision.have_qty > 0 ? 'parte' : 'nada'
  }

  const toBuy = pending.length > 0 || (need.toTaste && have !== 'todo')
  let grew = false
  if (decision.bought && decision.bought_amounts && decision.bought_amounts.length > 0) {
    grew = pending.some((a) => a.quantity > amountSum(decision.bought_amounts!, a.unit))
  } else {
    grew = Boolean(single && pending[0] && decision.bought_qty !== null && pending[0].quantity > decision.bought_qty)
  }
  return {
    need,
    decision,
    single,
    have,
    pending,
    toBuy,
    bought: decision.bought && !grew,
    boughtStale: decision.bought && grew,
  }
}

/** Cambios para «¿Tenéis ya en casa?». `qty` solo cuenta con «parte». */
export function haveDecision(line: Line, mode: HaveMode, qty = 0): Partial<Decision> {
  const { single } = line
  if (mode === 'nada') return { have_qty: null, have_unit: null, have_all: false, have_amounts: null }
  if (mode === 'todo') {
    return {
      have_qty: single?.quantity ?? null,
      have_unit: single?.unit ?? null,
      have_all: true,
      have_amounts: line.need.amounts.map((a) => ({ unit: a.unit, quantity: a.quantity })),
    }
  }
  if (!single) return { have_qty: null, have_unit: null, have_all: false, have_amounts: null }
  const have = r3(Math.min(Math.max(qty, 0), single.quantity))
  return { have_qty: have, have_unit: single.unit, have_all: false, have_amounts: [{ unit: single.unit, quantity: have }] }
}

/** Cambios al marcar o desmarcar «en el carro»: se guarda lo que faltaba en ese momento. */
export function boughtDecision(line: Line, bought: boolean): Partial<Decision> {
  const left = line.single ? (line.pending[0]?.quantity ?? 0) : null
  return {
    bought,
    bought_qty: bought ? left : null,
    bought_amounts: bought ? line.pending.map((a) => ({ unit: a.unit, quantity: a.quantity })) : null,
  }
}

/** "200 g + 1 ud", "al gusto"; con algo al gusto además de cantidades: "200 g + al gusto". */
export function formatAmounts(amounts: Amount[], toTaste = false): string {
  const parts = amounts.map((a) => formatQuantity(a.quantity, a.unit))
  if (toTaste) parts.push('al gusto')
  return parts.length ? parts.join(' + ') : 'al gusto'
}

// ── La lista ─────────────────────────────────────────────────────────────────────────────────────

export type ExtraUnit = 'envases' | 'g' | 'ml' | 'ud'

export type Extra = {
  id: string
  name: string
  section: Section
  bought: boolean
  /** Producto del catálogo, si el extra se eligió de Mercadona (no para texto libre). */
  product_id: string | null
  context: string | null
  /** Cantidad de compra, no de receta. */
  buy_qty: number | null
  buy_unit: ExtraUnit | null
  buy_format: string | null
  /** Cantidad que había al marcarlo comprado; si sube, vuelve a quedar pendiente. */
  bought_qty: number | null
}

export type Item = { kind: 'line'; line: Line } | { kind: 'extra'; extra: Extra }
/** Orden dentro de la sección: por coger, en el carro, ya en casa. */
export type ItemState = 'pending' | 'bought' | 'had'

export function extraPending(extra: Extra): boolean {
  if (!extra.bought) return true
  if (extra.product_id && extra.buy_qty !== null && extra.bought_qty !== null) return extra.buy_qty > extra.bought_qty
  return false
}

export const itemState = (item: Item): ItemState =>
  item.kind === 'extra' ? (extraPending(item.extra) ? 'pending' : 'bought') : !item.line.toBuy ? 'had' : item.line.bought ? 'bought' : 'pending'
const itemName = (item: Item) => (item.kind === 'extra' ? item.extra.name : item.line.need.ingredient.name)
const RANK: Record<ItemState, number> = { pending: 0, bought: 1, had: 2 }

export type ShoppingList = {
  sections: { section: Section; items: Item[] }[]
  /** Básicos que pide el menú y nadie ha pedido aún: en «¿Te falta algún básico?». */
  basics: Line[]
  /** Quitados con «Quitar de la lista». */
  excluded: Line[]
  total: number
  done: number
}

export function buildList(needs: Need[], decisions: Map<string, Decision>, extras: Extra[]): ShoppingList {
  const bySection = new Map<Section, Item[]>(SECTIONS.map((s) => [s, []]))
  const basics: Line[] = []
  const excluded: Line[] = []
  for (const need of needs) {
    const line = lineOf(need, decisions.get(need.ingredient.id))
    if (line.decision.excluded) excluded.push(line)
    else if (need.ingredient.is_basic && !line.decision.wanted) basics.push(line)
    else bySection.get(need.ingredient.section)!.push({ kind: 'line', line })
  }
  for (const extra of extras) bySection.get(extra.section)!.push({ kind: 'extra', extra })

  let total = 0
  let done = 0
  const sections = SECTIONS.flatMap((section) => {
    const items = bySection.get(section)!
    if (!items.length) return []
    items.sort((a, b) => RANK[itemState(a)] - RANK[itemState(b)] || itemName(a).localeCompare(itemName(b), 'es'))
    for (const item of items) {
      const state = itemState(item)
      if (state === 'had') continue
      total += 1
      if (state === 'bought') done += 1
    }
    return [{ section, items }]
  })
  return { sections, basics, excluded, total, done }
}
