// Estado de «Próxima compra»: lista activa del hogar, sin semana ni cantidades de receta.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Slot } from '../generator'
import { useHouseholdId } from './auth'
import { listDishes } from './dishes'
import { listIngredients, listLinksForDishes } from './ingredients'
import { loadWeek } from './menus'
import { catalogInfo, getProducts, listHabituals, type CatalogInfo, type CatalogRow } from './products'
import type { DishIngredient, Ingredient, Section } from './recipes'
import { buildList, itemState, weekNeeds, type DishInfo } from '../shopping/list'
import { weekProductId } from '../shopping/products'
import { oneSaleUnit } from '../shopping/purchase'
import { getShoppingList, listDecisions, listExtras } from './shopping'
import {
  addProductItem,
  addTextItem,
  ensureActivePurchaseList,
  finishPurchase,
  listPurchaseFavorites,
  listPurchaseHistory,
  listPurchaseItems,
  removePurchaseFavorite,
  removePurchaseItem,
  savePurchaseFavorite,
  setItemProduct,
  setItemStatus,
  setItemsStatus,
  textKey,
  type PurchaseHistory,
  type PurchaseItem,
  type PurchaseListRow,
} from './purchaseList'
import { supabase } from './supabase'

export type MenuSuggestion = {
  key: string
  name: string
  section: Section
  product: CatalogRow | null
}

export type FavoriteProduct = { product_id: string; name: string; section: Section; product: CatalogRow | null }

type Data = {
  list: PurchaseListRow | null
  items: PurchaseItem[]
  products: Map<string, CatalogRow>
  favorites: FavoriteProduct[]
  history: PurchaseHistory[]
  catalog: CatalogInfo | null
}

export function usePurchaseList() {
  const householdId = useHouseholdId()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const loadSeq = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const list = await ensureActivePurchaseList(householdId)
      const [items, favorites, history] = await Promise.all([
        listPurchaseItems(list.id),
        listPurchaseFavorites(householdId),
        listPurchaseHistory(householdId),
      ])
      const ids = [...new Set([
        ...items.flatMap((i) => (i.product_id ? [i.product_id] : [])),
        ...favorites.map((f) => f.product_id),
      ])]
      const [products, catalog] = await Promise.all([
        ids.length ? getProducts(ids) : Promise.resolve(new Map<string, CatalogRow>()),
        catalogInfo().catch(() => null),
      ])
      if (seq !== loadSeq.current) return
      setData({
        list,
        items,
        products,
        favorites: favorites.map((f) => ({ ...f, product: products.get(f.product_id) ?? null })),
        history,
        catalog,
      })
      setError(null)
    } catch (e) {
      if (seq === loadSeq.current) setError((e as Error).message)
    }
  }, [householdId])

  useEffect(() => {
    setData(null)
    void load()
  }, [load])

  // Sincronización de los dos móviles.
  const listId = data?.list?.id ?? null
  useEffect(() => {
    if (!listId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void load(), 350)
    }
    const channel = supabase.channel(`proxima-compra:${householdId}`)
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_list_items', filter: `list_id=eq.${listId}` }, later)
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_lists', filter: `household_id=eq.${householdId}` }, later)
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_favorites', filter: `household_id=eq.${householdId}` }, later)
    channel.subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [householdId, listId, load])

  const run = useCallback(async (task: () => Promise<void>) => {
    setSaving(true)
    setError(null)
    try {
      await task()
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }, [load])

  const addProduct = useCallback(
    (product: CatalogRow, section: Section) => {
      const list = data?.list
      if (!list) return
      return run(async () => addProductItem(householdId, list.id, product, section))
    },
    [data?.list, householdId, run],
  )

  const addText = useCallback(
    (name: string, section: Section) => {
      const list = data?.list
      if (!list) return
      return run(async () => addTextItem(householdId, list.id, name, section))
    },
    [data?.list, householdId, run],
  )

  const setStatus = useCallback(
    (item: PurchaseItem, status: PurchaseItem['status']) => run(async () => setItemStatus(item.id, status)),
    [run],
  )

  const setManyStatus = useCallback(
    (items: PurchaseItem[], status: PurchaseItem['status']) => run(async () => setItemsStatus(items.map((i) => i.id), status)),
    [run],
  )

  const removeItem = useCallback((item: PurchaseItem) => run(async () => removePurchaseItem(item.id)), [run])

  const associate = useCallback(
    (item: PurchaseItem, product: CatalogRow, section: Section) =>
      run(async () => {
        const list = data?.list
        if (!list) return
        await setItemProduct(item, list.id, product, section)
      }),
    [data?.list, run],
  )

  const saveFavorite = useCallback(
    (product: CatalogRow, section: Section) => run(async () => savePurchaseFavorite(householdId, product, section)),
    [householdId, run],
  )

  const deleteFavorite = useCallback(
    (productId: string) => run(async () => removePurchaseFavorite(householdId, productId)),
    [householdId, run],
  )

  const addFavorites = useCallback(
    (productIds: string[]) => {
      const list = data?.list
      if (!list) return
      const products = productIds
        .map((id) => data?.products.get(id) ?? data?.favorites.find((f) => f.product_id === id)?.product)
        .filter((p): p is CatalogRow => Boolean(p))
      return run(async () => {
        for (const product of products) await addProductItem(householdId, list.id, product, productSection(product))
      })
    },
    [data?.list, data?.products, data?.favorites, householdId, run],
  )

  const suggestionsFor = useCallback(
    async (weekStart: string): Promise<MenuSuggestion[]> => {
      const saved = await loadWeek(householdId, weekStart)
      if (!saved) return []
      const ids = [...new Set(saved.slots.flatMap((s) => [s.dishId, s.sideDishId]).filter((x): x is string => Boolean(x)))]
      const [dishes, links, ingredients, weekList, habituals] = await Promise.all([
        listDishes(householdId),
        listLinksForDishes(ids),
        listIngredients(householdId),
        getShoppingList(saved.menu.id),
        listHabituals(householdId),
      ])
      const decisions = weekList ? new Map((await listDecisions(weekList.id)).map(({ ingredient_id, ...d }) => [ingredient_id, d])) : new Map()
      const dishMap = new Map(dishes.map((d) => [d.id, d])) as Map<string, DishInfo>
      const needs = weekNeeds(saved.slots as Slot[], dishMap, links as DishIngredient[], new Map(ingredients.map((i) => [i.id, i])) as Map<string, Ingredient>, 2)
      const productIds = new Set<string>()
      const associations = new Map<string, string>()
      for (const n of needs) {
        const d = decisions.get(n.ingredient.id)
        const id = d ? weekProductId(d) : (habituals.find((h) => h.ingredient_id === n.ingredient.id)?.product_id ?? null)
        if (id) {
          associations.set(n.ingredient.id, id)
          productIds.add(id)
        }
      }
      const products = productIds.size ? await getProducts([...productIds]) : new Map<string, CatalogRow>()
      const out = new Map<string, MenuSuggestion>()
      for (const n of needs) {
        const productId = associations.get(n.ingredient.id)
        const product = productId ? (products.get(productId) ?? null) : null
        const key = product ? `p:${product.id}` : `i:${n.ingredient.id}`
        if (out.has(key)) continue
        out.set(key, { key, name: n.ingredient.name, section: n.ingredient.section, product })
      }
      return [...out.values()]
    },
    [householdId],
  )

  /** Pendientes de una lista semanal concreta, para la incorporación inicial explícita. */
  const weeklyPendingFor = useCallback(
    async (weekStart: string): Promise<MenuSuggestion[]> => {
      const saved = await loadWeek(householdId, weekStart)
      if (!saved) return []
      const ids = [...new Set(saved.slots.flatMap((s) => [s.dishId, s.sideDishId]).filter((x): x is string => Boolean(x)))]
      const [dishes, links, ingredients, weekList] = await Promise.all([
        listDishes(householdId),
        listLinksForDishes(ids),
        listIngredients(householdId),
        getShoppingList(saved.menu.id),
      ])
      if (!weekList) return []
      const [decisionRows, extras] = await Promise.all([listDecisions(weekList.id), listExtras(weekList.id)])
      const decisions = new Map(decisionRows.map(({ ingredient_id, ...d }) => [ingredient_id, d]))
      const needs = weekNeeds(
        saved.slots as Slot[],
        new Map(dishes.map((d) => [d.id, d])) as Map<string, DishInfo>,
        links as DishIngredient[],
        new Map(ingredients.map((i) => [i.id, i])) as Map<string, Ingredient>,
        2,
      )
      const built = buildList(needs, decisions, extras)
      const productIds = new Set<string>()
      const rows: { name: string; section: Section; productId: string | null }[] = []
      for (const section of built.sections) {
        for (const item of section.items) {
          if (itemState(item) !== 'pending') continue
          if (item.kind === 'extra') {
            rows.push({ name: item.extra.name, section: item.extra.section, productId: item.extra.product_id })
            if (item.extra.product_id) productIds.add(item.extra.product_id)
          } else {
            const productId = weekProductId(item.line.decision)
            rows.push({ name: item.line.need.ingredient.name, section: item.line.need.ingredient.section, productId })
            if (productId) productIds.add(productId)
          }
        }
      }
      const products = productIds.size ? await getProducts([...productIds]) : new Map<string, CatalogRow>()
      const out = new Map<string, MenuSuggestion>()
      for (const row of rows) {
        const product = row.productId ? (products.get(row.productId) ?? null) : null
        const key = product ? `p:${product.id}` : `t:${textKey(row.name)}`
        if (out.has(key)) continue
        out.set(key, { key, name: row.name, section: row.section, product })
      }
      return [...out.values()]
    },
    [householdId],
  )

  const addSuggestions = useCallback(
    (suggestions: MenuSuggestion[]) => {
      const list = data?.list
      if (!list) return
      return run(async () => {
        for (const s of suggestions) {
          if (s.product) await addProductItem(householdId, list.id, s.product, s.section)
          else await addTextItem(householdId, list.id, s.name, s.section)
        }
      })
    },
    [data?.list, householdId, run],
  )

  const addHistoryItems = useCallback(
    (historyItems: PurchaseItem[]) => {
      const list = data?.list
      if (!list || historyItems.length === 0) return
      return run(async () => {
        const ids = [...new Set(historyItems.flatMap((i) => (i.product_id ? [i.product_id] : [])))]
        const products = ids.length ? await getProducts(ids) : new Map<string, CatalogRow>()
        for (const item of historyItems) {
          const product = item.product_id ? products.get(item.product_id) : null
          if (product) await addProductItem(householdId, list.id, product, item.section)
          else await addTextItem(householdId, list.id, item.name, item.section)
        }
      })
    },
    [data?.list, householdId, run],
  )

  const finish = useCallback(
    (boughtIds: string[]) => {
      const list = data?.list
      if (!list) return
      return run(async () => {
        await finishPurchase(list.id, boughtIds)
      })
    },
    [data?.list, run],
  )

  const cost = useMemo(() => {
    let total = 0
    let missing = 0
    for (const item of data?.items ?? []) {
      if (item.status !== 'pending' || !item.product_id) continue
      const product = data?.products.get(item.product_id)
      if (!product) continue
      const unit = oneSaleUnit(product)
      if (unit.cost === null) missing++
      else total += unit.cost
    }
    return { total, missing }
  }, [data?.items, data?.products])

  return {
    loading: !data && !error,
    error,
    list: data?.list ?? null,
    items: data?.items ?? [],
    products: data?.products ?? new Map<string, CatalogRow>(),
    favorites: data?.favorites ?? [],
    history: data?.history ?? [],
    catalog: data?.catalog ?? null,
    saving,
    cost,
    addProduct,
    addText,
    setStatus,
    removeItem,
    associate,
    saveFavorite,
    deleteFavorite,
    addFavorites,
    suggestionsFor,
    addSuggestions,
    weeklyPendingFor,
    setManyStatus,
    addHistoryItems,
    finish,
    reload: load,
    dismissError: () => setError(null),
  }
}

function productSection(p: CatalogRow): Section {
  const c = (p.category ?? '').toLowerCase()
  if (c.includes('fruta') || c.includes('verdura')) return 'Fruta y verdura'
  if (c.includes('carne') || c.includes('pescado') || c.includes('marisco')) return 'Carne y pescado'
  if (c.includes('congelado')) return 'Congelados'
  if (c.includes('charcut') || c.includes('queso') || c.includes('huevo') || c.includes('leche')) return 'Refrigerados'
  if (c.includes('limpieza') || c.includes('higiene') || c.includes('cuidado')) return 'Otros'
  return 'Despensa'
}
