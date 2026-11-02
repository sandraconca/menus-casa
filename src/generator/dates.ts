// Fechas como texto 'AAAA-MM-DD', convertidas a nº de día (UTC) para no depender de la zona horaria.
import type { Meal, Slot } from './types'

const DAY_MS = 86_400_000

/** Días desde 1970-01-01. */
export function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

export function dateFromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

/** 1 = lunes … 7 = domingo. */
export function isoWeekday(day: number): number {
  return ((((day + 3) % 7) + 7) % 7) + 1
}

export const slotKey = (s: { date: string; meal: Meal }) => `${s.date}|${s.meal}`

/** Los 14 huecos vacíos (planificados) de la semana que empieza en `weekStart` (lunes). */
export function emptyWeek(weekStart: string): Slot[] {
  const start = dayNumber(weekStart)
  const slots: Slot[] = []
  for (let i = 0; i < 7; i++) {
    for (const meal of ['comida', 'cena'] as const) {
      slots.push({ date: dateFromDay(start + i), meal, status: 'planificado', dishId: null, locked: false })
    }
  }
  return slots
}
