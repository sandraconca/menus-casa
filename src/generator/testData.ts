// Datos de prueba para los tests del generador: datos/platos.csv y las reglas por defecto.
import platosCsv from '../../datos/platos.csv?raw'
import { validateDishCsv } from '../lib/csv'
import { DEFAULT_RULES } from './defaults'
import type { GenDish, Rule } from './types'

/** Los 36 platos de datos/platos.csv, con id = "d<fila>". Verduritas en tempura es acompañamiento (0007). */
export function csvDishes(): GenDish[] {
  return validateDishCsv(platosCsv).rows.map(({ line, dish }) => ({
    ...dish,
    id: `d${line}`,
    active: true,
    role: dish.name === 'Verduritas en tempura' ? 'acompanamiento' : dish.role,
  }))
}

/** Reglas por defecto: 0002 + 0004 (legumbres mínimo 2) + 0005 (weekday_effort desactivada) + 0006 (proteína distinta peso 12)
 * + 0007 (max_main_per_week en lugar de no_consecutive_main). */
export function defaultRules(): Rule[] {
  return DEFAULT_RULES.map((r) => ({ ...r, id: `${r.code}:${r.label}` }))
}

/** Plato mínimo para tests unitarios. */
export function dish(id: string, over: Partial<GenDish> = {}): GenDish {
  return {
    id,
    name: id,
    slot_fit: 'ambas',
    carb: 'ninguno',
    protein: 'ninguna',
    veg_level: 1,
    heaviness: 2,
    effort: 'normal',
    main_ingredient: id,
    preference: 1,
    active: true,
    role: 'plato',
    ...over,
  }
}
