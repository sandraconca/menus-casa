// Estado de la lista de la compra de una semana: carga, calcula (src/shopping) y guarda decisiones.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Slot } from '../generator'
import { NO_DECISION, buildList, weekIssues, weekNeeds, type Decision, type DishInfo, type Extra } from '../shopping/list'
import { useHouseholdId } from './auth'
import { listDishes } from './dishes'
import { listIngredients, listLinksForDishes } from './ingredients'
import { loadWeek, type Menu } from './menus'
import type { DishIngredient, Ingredient, Section } from './recipes'
import {
  addExtra as insertExtra,
  ensureShoppingList,
  getShoppingList,
  listDecisions,
  listExtras,
  removeExtra,
  saveDecision,
  setExtraBought,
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
}

/** Comensales mientras no haya selector (se guarda en shopping_lists.diners). */
const DEFAULT_DINERS = 2

export function useShopping(weekStart: string) {
  const householdId = useHouseholdId()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const saved = await loadWeek(householdId, weekStart)
    if (!saved) {
      setData({ menu: null, slots: [], dishes: new Map(), links: [], ingredients: new Map(), list: null, decisions: new Map(), extras: [] })
      return
    }
    const ids = [...new Set(saved.slots.flatMap((s) => [s.dishId, s.sideDishId]).filter((x): x is string => Boolean(x)))]
    const [dishes, links, ingredients, list] = await Promise.all([
      listDishes(householdId),
      listLinksForDishes(ids),
      listIngredients(householdId),
      getShoppingList(saved.menu.id),
    ])
    const [decisions, extras] = list ? await Promise.all([listDecisions(list.id), listExtras(list.id)]) : [[], []]
    setData({
      menu: saved.menu,
      slots: saved.slots,
      dishes: new Map(dishes.map((d) => [d.id, d])),
      links,
      ingredients: new Map(ingredients.map((i) => [i.id, i])),
      list,
      decisions: new Map(decisions.map(({ ingredient_id, ...d }) => [ingredient_id, d])),
      extras,
    })
  }, [householdId, weekStart])

  useEffect(() => {
    setData(null)
    load().catch((e: Error) => setError(e.message))
  }, [load])

  // Los guardados van en fila (el primero crea la lista); mientras haya alguno en marcha no se recarga.
  const queue = useRef(Promise.resolve())
  const pending = useRef(0)
  const dataRef = useRef(data)
  dataRef.current = data

  // Cambios del otro móvil (Realtime, migración 0012) y vuelta a la app: se recarga, agrupando avisos.
  const menuId = data?.menu?.id ?? null
  const listId = data?.list?.id ?? null
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => (pending.current ? later() : void load().catch(() => {})), 400)
    }
    const channel = supabase.channel(`compra:${householdId}:${weekStart}`)
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'weekly_menus', filter: `household_id=eq.${householdId}` }, later)
    if (menuId) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'menu_slots', filter: `menu_id=eq.${menuId}` }, later)
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'shopping_lists', filter: `menu_id=eq.${menuId}` }, later)
    }
    if (listId) {
      for (const table of ['shopping_list_ingredients', 'shopping_list_extras']) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `list_id=eq.${listId}` }, later)
      }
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

  /** Cambia el estado al momento y guarda en fila; si falla, enseña el error y recarga lo guardado. */
  const save = useCallback(
    (change: (d: Data) => Data, task: (list: ShoppingListRow) => Promise<void>) => {
      setData((d) => (d ? change(d) : d))
      setError(null)
      pending.current += 1
      queue.current = queue.current
        .then(async () => {
          const d = dataRef.current
          if (!d?.menu) return
          const list = d.list ?? (await ensureShoppingList(householdId, d.menu.id))
          if (!d.list) setData((x) => (x ? { ...x, list } : x))
          await task(list)
        })
        .catch(async (e: Error) => {
          setError(e.message)
          await load().catch(() => {})
        })
        .finally(() => {
          pending.current -= 1
        })
    },
    [householdId, load],
  )

  const decide = useCallback(
    (ingredientId: string, patch: Partial<Decision>) =>
      save(
        (d) => {
          const decisions = new Map(d.decisions)
          decisions.set(ingredientId, { ...(decisions.get(ingredientId) ?? NO_DECISION), ...patch })
          return { ...d, decisions }
        },
        (list) => saveDecision(householdId, list.id, ingredientId, patch),
      ),
    [save, householdId],
  )

  const addExtra = useCallback(
    (name: string, section: Section) => {
      const temp: Extra = { id: `nuevo-${Date.now()}`, name, section, bought: false }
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

  const toggleExtra = useCallback(
    (extra: Extra) =>
      save(
        (d) => ({ ...d, extras: d.extras.map((x) => (x.id === extra.id ? { ...x, bought: !x.bought } : x)) }),
        () => setExtraBought(extra.id, !extra.bought),
      ),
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
    return {
      diners,
      issues: weekIssues(data.slots, data.dishes, data.links),
      list: buildList(needs, data.decisions, data.extras),
    }
  }, [data])

  return {
    loading: !data && !error,
    error,
    hasMenu: Boolean(data?.menu),
    hasSlots: Boolean(data?.slots.some((s) => s.status === 'planificado' && s.dishId)),
    ...computed,
    decide,
    addExtra,
    toggleExtra,
    deleteExtra,
    dismissError: () => setError(null),
  }
}

