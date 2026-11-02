// Datos de prueba para los tests del generador: datos/platos.csv y las reglas por defecto.
import platosCsv from '../../datos/platos.csv?raw'
import { validateDishCsv } from '../lib/csv'
import type { GenDish, Rule } from './types'

/** Los 37 platos de datos/platos.csv, con id = "d<fila>". Verduritas en tempura es acompañamiento (0007). */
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
  const r = (code: string, label: string, kind: Rule['kind'], params: Rule['params'], weight = 1): Rule => ({
    id: `${code}:${label}`,
    code,
    label,
    kind,
    params,
    weight,
    active: code !== 'weekday_effort',
  })
  return [
    r('no_repeat_dish', 'No repetir plato en 10 días', 'dura', { days: 10 }),
    r('max_main_per_week', 'Ingrediente principal máximo 1 vez por semana', 'dura', {
      default: 1,
      limits: { pollo: null, atún: null, 'carne picada': 2, huevo: 2 },
    }),
    r('protein_min', 'Pescado mínimo', 'blanda', { protein: ['pescado_blanco', 'pescado_azul', 'marisco'], min: 3 }, 10),
    r('protein_min', 'Pescado azul mínimo', 'blanda', { protein: ['pescado_azul'], min: 1 }, 4),
    r('protein_min', 'Legumbres mínimo', 'blanda', { protein: ['legumbre'], min: 2 }, 8),
    r('protein_max', 'Carne máximo', 'blanda', { protein: ['carne_blanca', 'carne_roja', 'procesada'], max: 3 }, 8),
    r('protein_max', 'Procesada máximo', 'blanda', { protein: ['procesada'], max: 1 }, 6),
    r('protein_max', 'Huevo máximo', 'blanda', { protein: ['huevo'], max: 4 }, 4),
    r('carb_max_per_type', 'Cada hidrato máximo 2 veces', 'blanda', { max: 2, except: ['ninguno'] }, 6),
    r('carb_same_day', 'Hidrato distinto en comida y cena', 'blanda', {}, 5),
    r('veg_daily', 'Verdura todos los días', 'blanda', { min_level: 1 }, 8),
    r('veg_dinner_bonus', 'Verdura protagonista en la cena', 'blanda', {}, 2),
    r('heaviness_pair', 'Comida y cena complementarias', 'blanda', { max_sum: 4 }, 6),
    r('protein_same_day', 'Proteína distinta en comida y cena', 'blanda', {}, 12),
    r('recency_bonus', 'Premiar platos no comidos hace tiempo', 'blanda', { weeks: 3 }, 3),
    r('preference_bonus', 'Premiar favoritos', 'blanda', {}, 2),
    r('weekday_effort', 'Platos sencillos entre semana', 'blanda', { weekdays: [1, 2, 3, 4], avoid: 'elaborado' }, 3),
  ]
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
