// Semana del menú en la interfaz: fechas como texto 'AAAA-MM-DD' y huecos de una semana nueva.
// Funciones puras (sin Supabase ni React), con tests en week.test.ts.
import { dateFromDay, dayNumber, isoWeekday } from '../generator/dates'
import { emptyWeek, slotKey } from '../generator'
import type { Meal, Slot, SlotStatus } from '../generator'

/** Fila de default_slots: comidas fuera o libres fijas (1 = lunes … 7 = domingo). */
export type DefaultSlot = { weekday: number; meal: Meal; status: SlotStatus }

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const DAY_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

/** Fecha local de `d` como 'AAAA-MM-DD'. */
export function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const addDays = (date: string, n: number) => dateFromDay(dayNumber(date) + n)

/** Lunes de la semana de `date`. */
export function mondayOf(date: string): string {
  const day = dayNumber(date)
  return dateFromDay(day - isoWeekday(day) + 1)
}

/** true si es una fecha válida y cae en lunes (para leer la semana de la dirección). */
export function isMonday(date: string | null): date is string {
  return !!date && /^\d{4}-\d{2}-\d{2}$/.test(date) && dateFromDay(dayNumber(date)) === date && isoWeekday(dayNumber(date)) === 1
}

const dayOfMonth = (date: string) => Number(date.slice(8, 10))
const monthShort = (date: string) => MONTHS_SHORT[Number(date.slice(5, 7)) - 1]

/** "2 – 8 nov" o "30 nov – 6 dic". */
export function weekRange(weekStart: string): string {
  const end = addDays(weekStart, 6)
  const from = monthShort(weekStart) === monthShort(end) ? `${dayOfMonth(weekStart)}` : `${dayOfMonth(weekStart)} ${monthShort(weekStart)}`
  return `${from} – ${dayOfMonth(end)} ${monthShort(end)}`
}

/** 0 = lunes … 6 = domingo. */
export const weekdayIndex = (date: string) => isoWeekday(dayNumber(date)) - 1
export const dayShort = (date: string) => DAY_SHORT[weekdayIndex(date)]
export const dayLong = (date: string) => DAY_LONG[weekdayIndex(date)]
export const dayNumberOfMonth = dayOfMonth

/** "Miércoles 4 · Comida" */
export function slotTitle(date: string, meal: Meal): string {
  const name = dayLong(date)
  return `${name[0].toUpperCase()}${name.slice(1)} ${dayOfMonth(date)} · ${meal === 'comida' ? 'Comida' : 'Cena'}`
}

/**
 * Huecos de una semana nueva: se aplica la plantilla de comidas fuera/libres y los días anteriores a
 * `today` quedan libres (si se genera a mitad de semana, solo se rellena desde hoy).
 */
export function newWeekSlots(weekStart: string, defaults: DefaultSlot[], today: string): Slot[] {
  return emptyWeek(weekStart).map((s) => {
    if (s.date < today) return { ...s, status: 'libre' }
    const d = defaults.find((x) => x.weekday === weekdayIndex(s.date) + 1 && x.meal === s.meal)
    return d ? { ...s, status: d.status } : s
  })
}

/** Para el generador: los días pasados no se tocan (cuentan como bloqueados). */
export function freezePast(slots: Slot[], today: string): Slot[] {
  return slots.map((s) => (s.date < today && !s.locked ? { ...s, locked: true } : s))
}

/** Devuelve a cada hueco su `locked` original (deshace freezePast tras generar). */
export function restoreLocks(generated: Slot[], original: Slot[]): Slot[] {
  const locked = new Map(original.map((s) => [slotKey(s), s.locked]))
  return generated.map((s) => ({ ...s, locked: locked.get(slotKey(s)) ?? false }))
}
