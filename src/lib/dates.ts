// Utilidades de fechas para la interfaz (semanas de lunes a domingo).

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** Lunes de la semana que contiene `date` (hora local, a las 00:00). */
export function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (d.getDay() + 6) % 7 // lunes = 0 … domingo = 6
  d.setDate(d.getDate() - offset)
  return d
}

/** "Semana del 2 al 8 de noviembre" o "Semana del 30 de noviembre al 6 de diciembre". */
export function weekLabel(date: Date): string {
  const monday = startOfWeek(date)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const from =
    monday.getMonth() === sunday.getMonth()
      ? `${monday.getDate()}`
      : `${monday.getDate()} de ${MONTHS[monday.getMonth()]}`
  return `Semana del ${from} al ${sunday.getDate()} de ${MONTHS[sunday.getMonth()]}`
}

/** Nombre del día en minúsculas: "lunes", "miércoles"… */
export function weekdayName(date: Date): string {
  return WEEKDAYS[date.getDay()]
}
