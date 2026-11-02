// Tipos del generador. Datos planos: sin Supabase ni React.
import type { Carb, DishRole, Effort, Protein, SlotFit } from '../lib/catalog'

export type Meal = 'comida' | 'cena'
export type SlotStatus = 'planificado' | 'fuera' | 'libre'

export type GenDish = {
  id: string
  name: string
  slot_fit: SlotFit
  carb: Carb
  protein: Protein
  veg_level: number
  heaviness: number
  effort: Effort
  main_ingredient: string
  preference: number
  active: boolean
  /** Un acompañamiento nunca ocupa un hueco solo: va en `Slot.sideDishId`. */
  role: DishRole
}

/** Fila de la tabla rules. `params` y `weight` se usan tal cual. */
export type Rule = {
  id?: string
  code: string
  label: string
  kind: 'dura' | 'blanda'
  params: Record<string, unknown>
  weight: number
  active: boolean
}

/** Un hueco de la semana. Fechas como texto 'AAAA-MM-DD'. */
export type Slot = {
  date: string
  meal: Meal
  status: SlotStatus
  dishId: string | null
  /** Acompañamiento añadido al plato (opcional). */
  sideDishId?: string | null
  locked: boolean
}

/** Lo comido en semanas anteriores (menu_slots planificados con plato). */
export type HistoryEntry = { date: string; meal: Meal; dishId: string }

export type WeekInput = {
  /** Todos los platos del hogar, también los desactivados (el historial puede citarlos). */
  dishes: GenDish[]
  rules: Rule[]
  history: HistoryEntry[]
  /** Los 14 huecos de la semana. */
  slots: Slot[]
}

export type RuleStatus = 'cumple' | 'falta' | 'se_pasa'

export type RuleScore = {
  /** id de la regla, o su posición si no tiene id */
  key: string
  code: string
  label: string
  weight: number
  /** Aporte a la nota total (ya multiplicado por el peso). */
  points: number
  /** Valor actual de la semana: nº de platos de pescado, días sin verdura… */
  value: number
  /** Objetivo en texto ("≥ 3", "≤ 1"…), o null si la regla solo premia. */
  target: string | null
  status: RuleStatus
  /** Detalle opcional, p. ej. qué hidratos se pasan. */
  detail?: string
}

export type HardCode = 'D1' | 'D2' | 'D3' | 'D4'

export type SlotWarning = { slotKey: string; code: HardCode | 'vacio' | 'relajado'; message: string }

export type WeekScore = {
  total: number
  rules: RuleScore[]
  /** Reglas duras que no se cumplen (p. ej. por un plato elegido a mano). */
  warnings: SlotWarning[]
}
