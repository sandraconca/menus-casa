// Ajustes (docs/mockup/Ajustes.dc.html): cómo se enseñan y editan las reglas, el límite por ingrediente
// y las comidas fuera fijas. Funciones puras, con tests en settings.test.ts.
import type { Meal, Rule, SlotStatus } from '../generator'
import { mainKey } from '../generator/context'
import { cleanName } from './catalog'
import type { DefaultSlot } from './week'

// ── Importancia ────────────────────────────────────────────────────────────────

export const IMPORTANCE = [
  { label: 'Baja', weight: 3 },
  { label: 'Media', weight: 6 },
  { label: 'Alta', weight: 12 },
] as const
export type Importance = (typeof IMPORTANCE)[number]['label']

/**
 * Importancia que se marca para un peso. Si no es exactamente 3, 6 o 12, la más cercana (en proporción:
 * los pesos van doblando), y a igualdad la más alta. El peso no se toca hasta que se elige otra.
 */
export function importanceOf(weight: number): Importance {
  const dist = (w: number) => Math.abs(Math.log(weight / w))
  let best: (typeof IMPORTANCE)[number] = IMPORTANCE[0]
  for (const i of IMPORTANCE) if (dist(i.weight) <= dist(best.weight)) best = i
  return best.label
}

export const weightOf = (label: Importance) => IMPORTANCE.find((i) => i.label === label)!.weight

// ── Reglas agrupadas como en el mockup ─────────────────────────────────────────

export const RULE_GROUPS = ['Proteínas', 'Variedad', 'Verdura y ligereza', 'Premios', 'Otras'] as const
export type RuleGroup = (typeof RULE_GROUPS)[number]

/** Valor editable con − / +: qué parámetro, su unidad y sus límites. */
type ValueSpec = { param: string; unit: string; min: number; max: number }
type View = { group: RuleGroup; name: string; value?: ValueSpec }

const COUNT = { min: 0, max: 14 }

/** Clave que identifica una regla aunque se repita el código (las de proteína, por sus proteínas). */
export function ruleKey(rule: Pick<Rule, 'code' | 'params'>): string {
  const protein = rule.params.protein
  return Array.isArray(protein) ? `${rule.code}:${[...protein].sort().join(',')}` : rule.code
}

// En el orden del mockup.
const VIEWS: Record<string, View> = {
  'protein_min:marisco,pescado_azul,pescado_blanco': { group: 'Proteínas', name: 'Pescado', value: { param: 'min', unit: 'mínimo', ...COUNT } },
  'protein_min:pescado_azul': { group: 'Proteínas', name: 'Pescado azul', value: { param: 'min', unit: 'mínimo', ...COUNT } },
  'protein_min:legumbre': { group: 'Proteínas', name: 'Legumbres', value: { param: 'min', unit: 'mínimo', ...COUNT } },
  'protein_max:carne_blanca,carne_roja,procesada': { group: 'Proteínas', name: 'Carne y ave', value: { param: 'max', unit: 'máximo', ...COUNT } },
  'protein_max:procesada': { group: 'Proteínas', name: 'Embutido', value: { param: 'max', unit: 'máximo', ...COUNT } },
  'protein_max:huevo': { group: 'Proteínas', name: 'Huevo', value: { param: 'max', unit: 'máximo', ...COUNT } },
  no_repeat_dish: { group: 'Variedad', name: 'No repetir plato', value: { param: 'days', unit: 'días', min: 1, max: 28 } },
  max_main_per_week: { group: 'Variedad', name: 'Límite por ingrediente' },
  carb_max_per_type: { group: 'Variedad', name: 'Cada hidrato', value: { param: 'max', unit: 'veces máx.', min: 1, max: 14 } },
  carb_same_day: { group: 'Variedad', name: 'Hidrato distinto en comida y cena' },
  protein_same_day: { group: 'Variedad', name: 'Proteína distinta en comida y cena' },
  veg_daily: { group: 'Verdura y ligereza', name: 'Verdura todos los días' },
  veg_dinner_bonus: { group: 'Verdura y ligereza', name: 'Verdura protagonista en la cena' },
  heaviness_pair: { group: 'Verdura y ligereza', name: 'Comida y cena complementarias' },
  recency_bonus: { group: 'Premios', name: 'Platos que hace tiempo que no coméis', value: { param: 'weeks', unit: 'semanas', min: 1, max: 12 } },
  preference_bonus: { group: 'Premios', name: 'Favoritos' },
  weekday_effort: { group: 'Premios', name: 'Platos sencillos entre semana' },
}
const ORDER = Object.keys(VIEWS)

export type RuleItem = {
  rule: Rule
  name: string
  hard: boolean
  /** Valor actual con su unidad y límites, si la regla tiene uno editable. */
  value?: ValueSpec & { n: number }
  importance: Importance
}

/** Reglas por grupo y en el orden del mockup. Las que no conoce la pantalla van a «Otras» con su texto. */
export function groupRules(rules: Rule[]): { title: RuleGroup; items: RuleItem[] }[] {
  const items = rules
    .map((rule) => {
      const key = ruleKey(rule)
      const view = VIEWS[key] ?? { group: 'Otras', name: rule.label }
      const n = view.value ? Number(rule.params[view.value.param]) : NaN
      const item: RuleItem = {
        rule,
        name: view.name,
        hard: rule.kind === 'dura',
        value: view.value && Number.isFinite(n) ? { ...view.value, n } : undefined,
        importance: importanceOf(rule.weight),
      }
      return { item, group: view.group, order: ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length }
    })
    .sort((a, b) => a.order - b.order || a.item.name.localeCompare(b.item.name, 'es'))
  return RULE_GROUPS.map((title) => ({ title, items: items.filter((i) => i.group === title).map((i) => i.item) })).filter(
    (g) => g.items.length,
  )
}

/** Nuevo valor del parámetro (− / +), dentro de sus límites. */
export function stepValue(item: RuleItem, delta: number): Rule['params'] | null {
  if (!item.value) return null
  const n = Math.min(item.value.max, Math.max(item.value.min, item.value.n + delta))
  return n === item.value.n ? null : { ...item.rule.params, [item.value.param]: n }
}

// ── Restaurar valores por defecto ──────────────────────────────────────────────

export type RestorePlan = {
  updates: { id: string; patch: Pick<Rule, 'label' | 'kind' | 'params' | 'weight' | 'active'> }[]
  inserts: Rule[]
  deletes: string[]
}

/** Qué cambiar para dejar las reglas como las por defecto, conservando las filas (y sus id) que ya existen. */
export function restorePlan(current: Rule[], defaults: readonly Rule[]): RestorePlan {
  const byKey = new Map(current.map((r) => [ruleKey(r), r]))
  const plan: RestorePlan = { updates: [], inserts: [], deletes: [] }
  const used = new Set<string>()
  for (const d of defaults) {
    const found = byKey.get(ruleKey(d))
    const patch = { label: d.label, kind: d.kind, params: d.params, weight: d.weight, active: d.active }
    if (found?.id && !used.has(found.id)) {
      used.add(found.id)
      const same = JSON.stringify(patch) === JSON.stringify({ label: found.label, kind: found.kind, params: found.params, weight: found.weight, active: found.active })
      if (!same) plan.updates.push({ id: found.id, patch })
    } else plan.inserts.push({ ...d })
  }
  plan.deletes = current.filter((r) => r.id && !used.has(r.id)).map((r) => r.id!)
  return plan
}

// ── Límite por ingrediente (max_main_per_week) ─────────────────────────────────

/** Opciones del desplegable: 1, 2 o 3 veces, o sin límite (null). */
export const LIMIT_OPTIONS: (number | null)[] = [1, 2, 3, null]

export const limitLabel = (max: number | null) => (max === null ? 'Sin límite' : max === 1 ? '1 vez' : `${max} veces`)

export type Limits = { fallback: number | null; rows: { name: string; max: number | null }[] }

/** Lee los params de max_main_per_week: «Cualquier otro» y las excepciones por orden alfabético. */
export function readLimits(params: Rule['params']): Limits {
  const raw = (params.limits ?? {}) as Record<string, number | null>
  const fallback = params.default === null ? null : Number(params.default ?? 1)
  return {
    fallback,
    rows: Object.entries(raw)
      .map(([name, max]) => ({ name, max: max === null ? null : Number(max) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
  }
}

export function writeLimits(params: Rule['params'], limits: Limits): Rule['params'] {
  return { ...params, default: limits.fallback, limits: Object.fromEntries(limits.rows.map((r) => [r.name, r.max])) }
}

/** Añade una excepción (en minúsculas). null si está vacía o ya existe (sin mirar tildes ni mayúsculas). */
export function addLimit(limits: Limits, name: string, max: number | null = 2): Limits | null {
  const clean = cleanName(name).toLowerCase()
  if (!clean || limits.rows.some((r) => mainKey(r.name) === mainKey(clean))) return null
  return { ...limits, rows: [...limits.rows, { name: clean, max }].sort((a, b) => a.name.localeCompare(b.name, 'es')) }
}

/** Ingredientes principales de los platos que aún no tienen excepción, para sugerirlos al añadir. */
export function limitSuggestions(mains: string[], limits: Limits): string[] {
  const taken = new Set(limits.rows.map((r) => mainKey(r.name)))
  const out = new Map<string, string>()
  for (const m of mains) {
    const key = mainKey(m)
    if (key && !taken.has(key) && !out.has(key)) out.set(key, cleanName(m).toLowerCase())
  }
  return [...out.values()].sort((a, b) => a.localeCompare(b, 'es'))
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

// ── Comidas fuera fijas (default_slots) ────────────────────────────────────────

/** 'casa' = sin fila en default_slots (se planifica). */
export type DefaultState = 'casa' | Exclude<SlotStatus, 'planificado'>

export const nextDefault = (s: DefaultState): DefaultState => (s === 'casa' ? 'fuera' : s === 'fuera' ? 'libre' : 'casa')

/** Estado de cada hueco de la plantilla: [comidas lun–dom, cenas lun–dom]. */
export function defaultGrid(defaults: DefaultSlot[]): [DefaultState[], DefaultState[]] {
  const state = (weekday: number, meal: Meal): DefaultState => {
    const d = defaults.find((x) => x.weekday === weekday && x.meal === meal)
    return d && d.status !== 'planificado' ? d.status : 'casa'
  }
  const days = [1, 2, 3, 4, 5, 6, 7]
  return [days.map((w) => state(w, 'comida')), days.map((w) => state(w, 'cena'))]
}
