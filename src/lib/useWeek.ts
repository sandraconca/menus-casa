// Estado de una semana del menú (Semana, Equilibrio e Inicio): carga, genera y guarda cambios.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { generateWeek, scoreWeek, slotKey, suggestAlternatives, type Rule, type Slot, type WeekInput } from '../generator'
import { useHouseholdId } from './auth'
import type { Dish } from './catalog'
import { listDishes } from './dishes'
import {
  createMenu,
  listDefaultSlots,
  listRules,
  loadHistory,
  loadWeek,
  saveMenuScore,
  saveSlots,
  type Menu,
} from './menus'
import { supabase } from './supabase'
import { freezePast, isoDate, newWeekSlots, restoreLocks, type DefaultSlot } from './week'

type Base = { dishes: Dish[]; rules: Rule[]; defaults: DefaultSlot[] }
type Week = { menu: Menu | null; slots: Slot[]; history: WeekInput['history'] }

const randomSeed = () => Math.floor(Math.random() * 2 ** 31)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function useWeek(weekStart: string) {
  const householdId = useHouseholdId()
  const [base, setBase] = useState<Base | null>(null)
  const [week, setWeek] = useState<Week | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Platos descartados con «otra sugerencia» en esta visita, por hueco.
  const [discarded, setDiscarded] = useState<Map<string, string[]>>(new Map())
  const today = isoDate(new Date())

  useEffect(() => {
    Promise.all([listDishes(householdId), listRules(householdId), listDefaultSlots(householdId)]).then(
      ([dishes, rules, defaults]) => setBase({ dishes, rules, defaults }),
      (e: Error) => setError(e.message),
    )
  }, [householdId])

  const reload = useCallback(async () => {
    const [saved, history] = await Promise.all([loadWeek(householdId, weekStart), loadHistory(weekStart)])
    setWeek({ menu: saved?.menu ?? null, slots: saved?.slots ?? [], history })
    return saved
  }, [householdId, weekStart])

  useEffect(() => {
    setWeek(null)
    setNotice(null)
    setDiscarded(new Map())
    reload().catch((e: Error) => setError(e.message))
  }, [reload])

  // Cambios del otro móvil (Supabase Realtime, migración 0009): se recarga la semana. Los avisos llegan
  // de uno en uno (también los de los propios cambios), así que se agrupan; si hay un guardado en
  // marcha se espera a que termine.
  const busyRef = useRef(false)
  useEffect(() => {
    busyRef.current = busy
  }, [busy])
  const menuId = week?.menu?.id ?? null
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(() => (busyRef.current ? later() : void reload().catch(() => {})), 400)
    }
    const channel = supabase.channel(`semana:${householdId}:${weekStart}`).on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'weekly_menus', filter: `household_id=eq.${householdId}` },
      (p) => (p.new as { week_start?: string }).week_start === weekStart && later(),
    )
    if (menuId) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'menu_slots', filter: `menu_id=eq.${menuId}` }, later)
    }
    channel.subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [householdId, weekStart, menuId, reload])

  const input: WeekInput | null = useMemo(
    () => (base && week ? { dishes: base.dishes, rules: base.rules, history: week.history, slots: week.slots } : null),
    [base, week],
  )
  // Sin ningún plato puesto (p. ej. una semana pasada toda libre) no hay nada que puntuar.
  const score = useMemo(
    () => (input && input.slots.some((s) => s.status === 'planificado' && s.dishId) ? scoreWeek(input) : null),
    [input],
  )

  /** Ejecuta un cambio mostrando el error si falla (y recargando lo guardado). */
  const run = useCallback(
    async (task: () => Promise<void>) => {
      setBusy(true)
      setError(null)
      try {
        await task()
      } catch (e) {
        setError((e as Error).message)
        await reload().catch(() => {})
      } finally {
        setBusy(false)
      }
    },
    [reload],
  )

  /** Genera la semana vacía, o regenera los huecos sin bloquear (nunca los días pasados). */
  const generate = useCallback(
    () =>
      run(async () => {
        if (!input || !base || !week) return
        const current = week.slots.length ? week.slots : newWeekSlots(weekStart, base.defaults, today)
        const result = generateWeek({ ...input, slots: freezePast(current, today) }, randomSeed())
        const slots = restoreLocks(result.slots, current)
        const empty = result.warnings.filter((w) => w.code === 'vacio').length
        setNotice(empty ? `${empty} huecos se han quedado sin plato: no hay platos activos que encajen.` : null)
        setDiscarded(new Map())

        let menu = week.menu
        if (!menu) {
          menu = await createMenu(householdId, weekStart, result.seed, result.score.total)
          if (!menu) {
            // El otro móvil acaba de crearla: se enseña la suya (esperando a que termine de guardar los huecos).
            for (let i = 0; i < 4; i++) {
              const saved = await reload()
              if (saved?.slots.length) break
              await wait(700)
            }
            setNotice('El otro móvil acababa de crear esta semana: te enseño la suya.')
            return
          }
        } else {
          await saveMenuScore(menu.id, result.score.total, result.seed)
        }
        await saveSlots(menu.id, slots)
        setWeek({ ...week, menu, slots })
      }),
    [run, input, base, week, weekStart, today, householdId, reload],
  )

  /** Cambia un hueco y lo guarda. */
  const updateSlot = useCallback(
    (key: string, change: Partial<Slot>) =>
      run(async () => {
        if (!week?.menu || !input) return
        const slots = week.slots.map((s) => (slotKey(s) === key ? { ...s, ...change } : s))
        const slot = slots.find((s) => slotKey(s) === key)!
        setWeek({ ...week, slots })
        await saveSlots(week.menu.id, [slot])
        await saveMenuScore(week.menu.id, scoreWeek({ ...input, slots }).total)
      }),
    [run, week, input],
  )

  /** «Otra sugerencia»: la mejor alternativa que no sea la actual ni una ya descartada. */
  const suggest = useCallback(
    (key: string) => {
      if (!input) return
      const current = input.slots.find((s) => slotKey(s) === key)?.dishId
      const seen = [...(discarded.get(key) ?? []), ...(current ? [current] : [])]
      const [best] = suggestAlternatives(input, key, { limit: 1, exclude: seen })
      if (!best) {
        setNotice('No quedan más sugerencias para ese hueco: vuelvo a empezar por las mejores.')
        setDiscarded((d) => new Map(d).set(key, []))
        return
      }
      setNotice(null)
      setDiscarded((d) => new Map(d).set(key, seen))
      void updateSlot(key, { dishId: best.dishId, sideDishId: null, locked: false })
    },
    [input, discarded, updateSlot],
  )

  return {
    loading: !input && !error,
    error,
    notice,
    busy,
    today,
    dishes: base?.dishes ?? [],
    input,
    menu: week?.menu ?? null,
    slots: week?.slots ?? [],
    score,
    generate,
    updateSlot,
    suggest,
    dismissNotice: () => setNotice(null),
  }
}
