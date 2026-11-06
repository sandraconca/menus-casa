// Estado de la lista de la compra de una semana: carga, calcula (src/shopping) y guarda decisiones.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Slot } from '../generator'
import { NO_DECISION, buildList, weekIssues, weekNeeds, type Decision, type DishInfo, type Extra } from '../shopping/list'
import {
  equivalenceKey,
  formatFingerprint,
  purchaseFor,
  purchaseKey,
  type Equivalence,
  type ExtraPurchase,
  type ManualPurchase,
  type PurchaseResult,
  type PurchaseUnit,
} from '../shopping/purchase'
import { chooseProduct, habitualsToApply, removeProduct, weekProductId, type Habitual } from '../shopping/products'
import { buildShoppingSnapshot } from '../shopping/mercadona-export'
import { useHouseholdId } from './auth'
import { listDishes } from './dishes'
import { listIngredients, listLinksForDishes } from './ingredients'
import { loadWeek, type Menu } from './menus'
import { CATALOG_CONTEXT, catalogInfo, getProducts, listHabituals, saveHabitual, type CatalogInfo, type CatalogRow } from './products'
import type { DishIngredient, Ingredient, Section } from './recipes'
import {
  addExtra as insertExtra,
  applyHabituals,
  ensureShoppingList,
  getShoppingList,
  insertProductExtra,
  listDecisions,
  listEquivalences,
  listExtras,
  listPurchases,
  removeExtra,
  removePurchase,
  saveDecision,
  saveEquivalence,
  savePurchase,
  setExtraBought,
  updateExtra as patchExtra,
  type ShoppingListRow,
} from './shopping'
import { supabase } from './supabase'

type Data = {
  menu: Menu | null
  slots: Slot[]
  dishes: Map<string, DishInfo>
  links: DishIngredient[]
  ingredients: Map<string, Ingredient>
  list: ShoppingListRow | null
  decisions: Map<string, Decision>
  extras: Extra[]
  habituals: Map<string, Habitual>
  /** Cantidad manual por producto (la clave real lleva lista + contexto + producto). */
  purchases: Map<string, ManualPurchase>
  /** Equivalencias revisadas, por contexto|producto. */
  equivalences: Map<string, Equivalence>
  /** Productos del catálogo que usa esta semana (elegidos y habituales). */
  products: Map<string, CatalogRow>
  catalog: CatalogInfo | null
  /** El catálogo no ha respondido: la lista funciona igual, sin productos. */
  catalogError: boolean
  /** Ya se ha intentado cargar lo del catálogo (va después de la lista, para no hacerla esperar). */
  catalogReady: boolean
}

/** Comensales mientras no haya selector (se guarda en shopping_lists.diners). */
const DEFAULT_DINERS = 2
const r3 = (n: number) => Math.round(n * 1000) / 1000

const EMPTY: Omit<Data, 'menu'> = {
  slots: [],
  dishes: new Map(),
  links: [],
  ingredients: new Map(),
  list: null,
  decisions: new Map(),
  extras: [],
  habituals: new Map(),
  purchases: new Map(),
  equivalences: new Map(),
  products: new Map(),
  catalog: null,
  catalogError: false,
  catalogReady: false,
}

/** Lo del catálogo no debe tumbar la lista: si falla, se sigue sin productos. */
async function loadCatalog(householdId: string, productIds: string[]) {
  try {
    const [habituals, catalog] = await Promise.all([listHabituals(householdId), catalogInfo()])
    const ids = [...new Set([...productIds, ...habituals.map((h) => h.product_id)])]
    const products = await getProducts(ids)
    return { habituals: new Map(habituals.map((h) => [h.ingredient_id, h])), products, catalog, catalogError: false, catalogReady: true }
  } catch {
    return { habituals: new Map<string, Habitual>(), products: new Map<string, CatalogRow>(), catalog: null, catalogError: true, catalogReady: true }
  }
}

export function useShopping(weekStart: string) {
  const householdId = useHouseholdId()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  // Cada carga lleva un número: si llega tarde (otra semana, otra recarga), se descarta.
  const loadSeq = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    const saved = await loadWeek(householdId, weekStart)
    if (!saved) {
      if (seq === loadSeq.current) setData({ menu: null, ...EMPTY })
      return
    }
    const ids = [...new Set(saved.slots.flatMap((s) => [s.dishId, s.sideDishId]).filter((x): x is string => Boolean(x)))]
    const [dishes, links, ingredients, list] = await Promise.all([
      listDishes(householdId),
      listLinksForDishes(ids),
      listIngredients(householdId),
      getShoppingList(saved.menu.id),
    ])
    const decisions = list ? await listDecisions(list.id) : []
    const extras = list ? await listExtras(list.id) : []
    // 0015 puede no estar aplicada todavía: no debe tumbar la lista que ya funcionaba.
    const purchases = list ? await listPurchases(list.id).catch(() => []) : []
    const equivalences = await listEquivalences(householdId).catch(() => [])
    if (seq !== loadSeq.current) return
    // Primero la lista (con lo del catálogo que ya hubiera de esta semana); el catálogo, después:
    // si no responde, supabase-js reintenta varios segundos y la lista no debe esperar.
    setData((prev) => ({
      menu: saved.menu,
      slots: saved.slots,
      dishes: new Map(dishes.map((d) => [d.id, d])),
      links,
      ingredients: new Map(ingredients.map((i) => [i.id, i])),
      list,
      decisions: new Map(decisions.map(({ ingredient_id, ...d }) => [ingredient_id, d])),
      extras,
      purchases: new Map(purchases.map((p) => [p.product_id, { qty: p.buy_qty, unit: p.buy_unit, format: p.buy_format }])),
      equivalences: new Map(equivalences.map((e) => [equivalenceKey(e.context, e.productId), e])),
      habituals: prev?.menu?.id === saved.menu.id ? prev.habituals : new Map(),
      products: prev?.menu?.id === saved.menu.id ? prev.products : new Map(),
      catalog: prev?.catalog ?? null,
      catalogError: prev?.menu?.id === saved.menu.id ? prev.catalogError : false,
      catalogReady: prev?.menu?.id === saved.menu.id ? prev.catalogReady : false,
    }))
    const catalog = await loadCatalog(householdId, [
      ...decisions.flatMap((d) => (d.product_id ? [d.product_id] : [])),
      ...extras.flatMap((e) => (e.product_id ? [e.product_id] : [])),
    ])
    if (seq !== loadSeq.current) return
    setData((prev) => (prev?.menu?.id === saved.menu.id ? { ...prev, ...catalog, products: new Map([...prev.products, ...catalog.products]) } : prev))
  }, [householdId, weekStart])

  useEffect(() => {
    setData(null)
    setError(null)
    load().catch((e: Error) => setError(e.message))
  }, [load])

  // Los guardados van en fila; mientras haya alguno en marcha no se recarga.
  const queue = useRef(Promise.resolve())
  const pending = useRef(0)
  const dataRef = useRef(data)
  dataRef.current = data
  // Lista de cada menú, para que un guardado vaya siempre a la semana donde se hizo.
  const lists = useRef(new Map<string, ShoppingListRow>())
  if (data?.menu && data.list) lists.current.set(data.menu.id, data.list)

  // Cambios del otro móvil (Realtime, migraciones 0012 y 0013) y vuelta a la app: se recarga, agrupando avisos.
  const menuId = data?.menu?.id ?? null
  const listId = data?.list?.id ?? null
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => (pending.current ? later() : void load().catch(() => {})), 400)
    }
    const channel = supabase.channel(`compra:${householdId}:${weekStart}`)
    const hh = `household_id=eq.${householdId}`
    const on = (table: string, filter: string, event: 'INSERT' | 'UPDATE' | '*' = '*') =>
      channel.on('postgres_changes', { event, schema: 'public', table, filter }, later)
    // Supabase no filtra los borrados: se escuchan aparte y sin filtro (solo llega el id).
    const onDelete = (table: string) => channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, later)

    on('weekly_menus', hh, 'INSERT')
    // Recetas: raciones, ingredientes y cantidades.
    on('dishes', hh, 'UPDATE')
    on('ingredients', hh)
    on('dish_ingredients', hh, 'INSERT')
    on('dish_ingredients', hh, 'UPDATE')
    onDelete('dish_ingredients')
    on('household_products', hh, 'INSERT')
    on('household_products', hh, 'UPDATE')
    onDelete('household_products')
    on('product_equivalences', hh, 'INSERT')
    on('product_equivalences', hh, 'UPDATE')
    onDelete('product_equivalences')
    if (menuId) {
      on('menu_slots', `menu_id=eq.${menuId}`, 'INSERT')
      on('menu_slots', `menu_id=eq.${menuId}`, 'UPDATE')
      onDelete('menu_slots')
      on('shopping_lists', `menu_id=eq.${menuId}`, 'INSERT')
    }
    if (listId) {
      on('shopping_list_ingredients', `list_id=eq.${listId}`, 'INSERT')
      on('shopping_list_ingredients', `list_id=eq.${listId}`, 'UPDATE')
      on('shopping_list_extras', `list_id=eq.${listId}`, 'INSERT')
      on('shopping_list_extras', `list_id=eq.${listId}`, 'UPDATE')
      onDelete('shopping_list_extras')
      on('shopping_purchases', `list_id=eq.${listId}`, 'INSERT')
      on('shopping_purchases', `list_id=eq.${listId}`, 'UPDATE')
      onDelete('shopping_purchases')
    }
    channel.subscribe()
    const onVisible = () => document.visibilityState === 'visible' && later()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [householdId, weekStart, menuId, listId, load])

  /**
   * Cambia el estado al momento y guarda en fila, siempre en la semana donde se hizo el cambio
   * (aunque mientras tanto se haya pasado a otra). Si falla, enseña el error y recarga lo guardado.
   */
  const save = useCallback(
    (change: (d: Data) => Data, task: (list: ShoppingListRow) => Promise<void>) => {
      const origin = dataRef.current?.menu?.id
      if (!origin) return
      const same = (d: Data | null) => d?.menu?.id === origin
      setData((d) => (d && same(d) ? change(d) : d))
      setError(null)
      setSaving(true)
      pending.current += 1
      queue.current = queue.current
        .then(async () => {
          let list = lists.current.get(origin)
          if (!list) {
            list = await ensureShoppingList(householdId, origin)
            lists.current.set(origin, list)
            const created = list
            setData((x) => (x && same(x) && !x.list ? { ...x, list: created } : x))
          }
          await task(list)
          setLastSavedAt(Date.now())
        })
        .catch(async (e: Error) => {
          setError(e.message)
          if (same(dataRef.current)) await load().catch(() => {})
        })
        .finally(() => {
          pending.current -= 1
          if (pending.current === 0) setSaving(false)
        })
    },
    [householdId, load],
  )

  const patchDecision = (d: Data, ingredientId: string, patch: Partial<Decision>): Data => {
    const decisions = new Map(d.decisions)
    decisions.set(ingredientId, { ...(decisions.get(ingredientId) ?? NO_DECISION), ...patch })
    return { ...d, decisions }
  }

  const decide = useCallback(
    (ingredientId: string, patch: Partial<Decision>) =>
      save(
        (d) => patchDecision(d, ingredientId, patch),
        (list) => saveDecision(householdId, list.id, ingredientId, patch),
      ),
    [save, householdId],
  )

  /** Elige producto para esta semana y, si se pide, lo guarda como habitual del hogar. */
  const pickProduct = useCallback(
    (ingredientId: string, product: CatalogRow, asHabitual: boolean) => {
      const d = dataRef.current
      if (!d) return
      const oldId = weekProductId(d.decisions.get(ingredientId))
      const patch = chooseProduct(d.decisions.get(ingredientId) ?? NO_DECISION, product.id)
      const oldContext = oldId ? (d.products.get(oldId)?.context ?? CATALOG_CONTEXT) : null
      save(
        (x) => {
          const next = patchDecision(x, ingredientId, patch)
          const products = new Map(x.products).set(product.id, product)
          const habituals = asHabitual
            ? new Map(x.habituals).set(ingredientId, { ingredient_id: ingredientId, product_id: product.id, piece_grams: x.habituals.get(ingredientId)?.piece_grams ?? null })
            : x.habituals
          const purchases = oldId && oldId !== product.id ? new Map([...x.purchases].filter(([id]) => id !== oldId)) : x.purchases
          return { ...next, products, habituals, purchases }
        },
        async (list) => {
          await saveDecision(householdId, list.id, ingredientId, patch)
          if (asHabitual) await saveHabitual(householdId, ingredientId, product.id)
          if (oldId && oldId !== product.id && oldContext) await removePurchase(list.id, oldContext, oldId)
        },
      )
    },
    [save, householdId],
  )

  const dropProduct = useCallback(
    (ingredientId: string) => {
      const d = dataRef.current
      const oldId = d ? weekProductId(d.decisions.get(ingredientId)) : null
      const context = oldId ? (d?.products.get(oldId)?.context ?? CATALOG_CONTEXT) : CATALOG_CONTEXT
      const patch = removeProduct()
      save(
        (x) => {
          const purchases = oldId ? new Map([...x.purchases].filter(([id]) => id !== oldId)) : x.purchases
          return { ...patchDecision(x, ingredientId, patch), purchases }
        },
        async (list) => {
          await saveDecision(householdId, list.id, ingredientId, patch)
          if (oldId) await removePurchase(list.id, context, oldId)
        },
      )
    },
    [save, householdId],
  )

  /** Cantidad final editada de un producto; `qty` en envases o en la base del producto. */
  const setManualPurchase = useCallback(
    (productId: string, qty: number, unit: PurchaseUnit) => {
      const d = dataRef.current
      const product = d?.products.get(productId)
      if (!d || !product) return
      const manual: ManualPurchase = { qty, unit, format: formatFingerprint(product) }
      save(
        (x) => ({ ...x, purchases: new Map(x.purchases).set(productId, manual) }),
        (list) => savePurchase(householdId, list.id, product.context, productId, manual),
      )
    },
    [save, householdId],
  )

  const resetManualPurchase = useCallback(
    (productId: string) => {
      const d = dataRef.current
      const context = d?.products.get(productId)?.context ?? CATALOG_CONTEXT
      save(
        (x) => {
          const purchases = new Map(x.purchases)
          purchases.delete(productId)
          return { ...x, purchases }
        },
        (list) => removePurchase(list.id, context, productId),
      )
    },
    [save],
  )

  const addEquivalence = useCallback(
    (productId: string, pieceGrams: number) => {
      const d = dataRef.current
      const product = d?.products.get(productId)
      if (!d || !product || !(pieceGrams > 0)) return
      const eq: Equivalence = { productId, context: product.context, format: formatFingerprint(product), pieceGrams }
      save(
        (x) => ({ ...x, equivalences: new Map(x.equivalences).set(equivalenceKey(eq.context, productId), eq) }),
        () => saveEquivalence(householdId, eq),
      )
    },
    [save, householdId],
  )

  const addExtra = useCallback(
    (name: string, section: Section) => {
      const temp: Extra = {
        id: `nuevo-${Date.now()}`,
        name,
        section,
        bought: false,
        product_id: null,
        context: null,
        buy_qty: null,
        buy_unit: null,
        buy_format: null,
        bought_qty: null,
      }
      save(
        (d) => ({ ...d, extras: [...d.extras, temp] }),
        async (list) => {
          const extra = await insertExtra(householdId, list.id, name, section)
          setData((d) => (d ? { ...d, extras: d.extras.map((x) => (x.id === temp.id ? extra : x)) } : d))
        },
      )
    },
    [save, householdId],
  )

  /** Añade un producto del catálogo como compra extra; si ya está, acumula cantidad. */
  const addProductExtra = useCallback(
    (product: CatalogRow, qty: number, unit: PurchaseUnit, section: Section) => {
      const d = dataRef.current
      if (!d || !(qty > 0)) return
      const format = formatFingerprint(product)
      const existing = d.extras.find((e) => e.product_id === product.id)
      if (existing) {
        const nextQty = r3((existing.buy_qty ?? 0) + qty)
        save(
          (x) => ({ ...x, extras: x.extras.map((e) => (e.id === existing.id ? { ...e, buy_qty: nextQty, buy_unit: unit, buy_format: format, section } : e)) }),
          () => patchExtra(existing.id, { buy_qty: nextQty, buy_unit: unit, buy_format: format, section }),
        )
        return
      }
      const temp: Extra = {
        id: `nuevo-${Date.now()}`,
        name: product.name,
        section,
        bought: false,
        product_id: product.id,
        context: product.context,
        buy_qty: qty,
        buy_unit: unit,
        buy_format: format,
        bought_qty: null,
      }
      save(
        (x) => ({ ...x, extras: [...x.extras, temp] }),
        async (list) => {
          const extra = await insertProductExtra(householdId, list.id, {
            name: product.name,
            section,
            productId: product.id,
            context: product.context,
            qty,
            unit,
            format,
          })
          setData((x) => (x ? { ...x, extras: x.extras.map((e) => (e.id === temp.id ? extra : e)) } : x))
        },
      )
    },
    [save, householdId],
  )

  const setExtraQuantity = useCallback(
    (extra: Extra, qty: number) => {
      if (!(qty > 0)) return
      save(
        (d) => ({ ...d, extras: d.extras.map((e) => (e.id === extra.id ? { ...e, buy_qty: qty } : e)) }),
        () => patchExtra(extra.id, { buy_qty: qty }),
      )
    },
    [save],
  )

  const setExtraSection = useCallback(
    (extra: Extra, section: Section) =>
      save(
        (d) => ({ ...d, extras: d.extras.map((e) => (e.id === extra.id ? { ...e, section } : e)) }),
        () => patchExtra(extra.id, { section }),
      ),
    [save],
  )

  /** Convierte un texto libre en producto o cambia el producto, acumulando si ya existía. */
  const setExtraProduct = useCallback(
    (extra: Extra, product: CatalogRow, qty: number, unit: PurchaseUnit, section: Section) => {
      const d = dataRef.current
      if (!d || !(qty > 0)) return
      const format = formatFingerprint(product)
      const other = d.extras.find((e) => e.product_id === product.id && e.id !== extra.id)
      if (other) {
        const nextQty = r3((other.buy_qty ?? 0) + qty)
        save(
          (x) => ({
            ...x,
            extras: x.extras
              .filter((e) => e.id !== extra.id)
              .map((e) => (e.id === other.id ? { ...e, buy_qty: nextQty, buy_unit: unit, buy_format: format, section } : e)),
          }),
          async () => {
            await patchExtra(other.id, { buy_qty: nextQty, buy_unit: unit, buy_format: format, section })
            await removeExtra(extra.id)
          },
        )
        return
      }
      save(
        (x) => ({
          ...x,
          extras: x.extras.map((e) =>
            e.id === extra.id
              ? { ...e, name: product.name, section, product_id: product.id, context: product.context, buy_qty: qty, buy_unit: unit, buy_format: format, bought: false, bought_qty: null }
              : e,
          ),
        }),
        () =>
          patchExtra(extra.id, {
            name: product.name,
            section,
            product_id: product.id,
            context: product.context,
            buy_qty: qty,
            buy_unit: unit,
            buy_format: format,
            bought: false,
            bought_qty: null,
          }),
      )
    },
    [save],
  )

  const toggleExtra = useCallback(
    (extra: Extra) => {
      const next = !extra.bought
      save(
        (d) => ({ ...d, extras: d.extras.map((x) => (x.id === extra.id ? { ...x, bought: next, bought_qty: next ? extra.buy_qty : null } : x)) }),
        () => setExtraBought(extra, next),
      )
    },
    [save],
  )

  const deleteExtra = useCallback(
    (extra: Extra) =>
      save(
        (d) => ({ ...d, extras: d.extras.filter((x) => x.id !== extra.id) }),
        () => removeExtra(extra.id),
      ),
    [save],
  )

  const computed = useMemo(() => {
    if (!data?.menu) return null
    const diners = data.list?.diners ?? DEFAULT_DINERS
    const needs = weekNeeds(data.slots, data.dishes, data.links, data.ingredients, diners)
    const listId = data.list?.id ?? 'sin-lista'
    const manual = new Map<string, ManualPurchase>()
    for (const [productId, m] of data.purchases) manual.set(purchaseKey(listId, CATALOG_CONTEXT, productId), m)
    const extraPurchases: ExtraPurchase[] = []
    for (const e of data.extras) {
      if (!e.product_id || e.buy_qty === null || !e.buy_unit || !e.buy_format) continue
      const product = data.products.get(e.product_id)
      if (!product) continue
      extraPurchases.push({ id: e.id, name: e.name, section: e.section, product, qty: e.buy_qty, unit: e.buy_unit, format: e.buy_format })
    }
    const purchase: PurchaseResult = purchaseFor({
      listId,
      context: CATALOG_CONTEXT,
      needs,
      decisions: data.decisions,
      products: data.products,
      equivalences: data.equivalences,
      manual,
      extras: extraPurchases,
    })
    return {
      diners,
      needs,
      issues: weekIssues(data.slots, data.dishes, data.links),
      list: buildList(needs, data.decisions, data.extras),
      purchase,
    }
  }, [data])

  // Producto habitual en las líneas sin producto de esta semana: se fija y se guarda una vez.
  const applied = useRef(new Set<string>())
  useEffect(() => {
    if (!data?.menu || !computed || !data.catalogReady) return
    const menu = data.menu.id
    const todo = habitualsToApply(
      computed.needs.map((n) => n.ingredient.id),
      data.decisions,
      data.habituals,
      // La función pura filtra las fichas ausentes o no publicadas: no se aplican solas.
      data.products.values(),
    ).filter((t) => !applied.current.has(`${menu}:${t.ingredientId}`))
    if (todo.length === 0) return
    for (const t of todo) applied.current.add(`${menu}:${t.ingredientId}`)
    const items = todo.map((t) => ({ ...t, existing: data.decisions.has(t.ingredientId) }))
    save(
      (d) => items.reduce((x, t) => patchDecision(x, t.ingredientId, { product_id: t.productId, product_state: 'habitual' }), d),
      (list) => applyHabituals(householdId, list.id, items),
    )
  }, [data, computed, save, householdId])

  return {
    loading: !data && !error,
    error,
    hasMenu: Boolean(data?.menu),
    hasSlots: Boolean(data?.slots.some((s) => s.status === 'planificado' && s.dishId)),
    diners: computed?.diners,
    issues: computed?.issues,
    list: computed?.list,
    listId: data?.list?.id ?? null,
    purchase: computed?.purchase ?? null,
    purchases: data?.purchases ?? new Map<string, ManualPurchase>(),
    equivalences: data?.equivalences ?? new Map<string, Equivalence>(),
    saving,
    lastSavedAt,
    products: data?.products ?? new Map<string, CatalogRow>(),
    habituals: data?.habituals ?? new Map<string, Habitual>(),
    catalog: data?.catalog ?? null,
    catalogError: data?.catalogError ?? false,
    catalogReady: data?.catalogReady ?? false,
    decide,
    pickProduct,
    dropProduct,
    setManualPurchase,
    resetManualPurchase,
    addEquivalence,
    addExtra,
    addProductExtra,
    setExtraQuantity,
    setExtraSection,
    setExtraProduct,
    toggleExtra,
    deleteExtra,
    dismissError: () => setError(null),
    /** Exportación temporal de diagnóstico; solo se usa desde una página de desarrollo. */
    exportSnapshot: () => {
      if (!data?.menu || !data.list || !computed) throw new Error('La lista todavía no está cargada.')
      return buildShoppingSnapshot({
        weekStart,
        menuId: data.menu.id,
        listId: data.list.id,
        context: CATALOG_CONTEXT,
        diners: computed.diners,
        needs: computed.needs,
        decisions: data.decisions,
        products: new Map(data.products),
        manual: data.purchases,
        equivalences: data.equivalences,
        extras: data.extras,
      })
    },
  }
}
