// Ingredientes de los platos: unidades, nombres y lectura de datos/recetas.csv (paso A de la lista de la compra).
// Funciones puras, con tests en recipes.test.ts.
import { cleanName, searchKey } from './catalog'
import { parseCsv } from './csv'

export const UNITS = ['g', 'ml', 'ud'] as const
export type Unit = (typeof UNITS)[number]

export const SECTIONS = ['Fruta y verdura', 'Carne y pescado', 'Refrigerados', 'Despensa', 'Congelados', 'Otros'] as const
export type Section = (typeof SECTIONS)[number]

export type IngredientsStatus = 'pendiente' | 'revisado'

export type Ingredient = {
  id: string
  name: string
  name_norm: string
  section: Section
  is_basic: boolean
  /** Términos alternativos para buscar el producto (0010). Vacío si no se han definido. */
  aliases: string[]
}
export type DishIngredient = {
  id: string
  dish_id: string
  ingredient_id: string
  quantity: number | null
  unit: Unit | null
  note: string | null
}

/** Nombre para comparar ingredientes y platos: minúsculas, sin tildes ni espacios sobrantes. */
export const ingredientKey = (name: string) => searchKey(name)

/** "0,5" o "0.5" → 0.5. null si no es un número válido mayor que cero. */
export function parseQuantity(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return n > 0 ? n : null
}

const UNIT_ALIASES: Record<string, { unit: Unit; factor: number }> = {
  g: { unit: 'g', factor: 1 },
  gr: { unit: 'g', factor: 1 },
  gramos: { unit: 'g', factor: 1 },
  kg: { unit: 'g', factor: 1000 },
  ml: { unit: 'ml', factor: 1 },
  l: { unit: 'ml', factor: 1000 },
  litro: { unit: 'ml', factor: 1000 },
  litros: { unit: 'ml', factor: 1000 },
  ud: { unit: 'ud', factor: 1 },
  u: { unit: 'ud', factor: 1 },
  unidad: { unit: 'ud', factor: 1 },
  unidades: { unit: 'ud', factor: 1 },
}

/** Pasa a la unidad interna (g, ml o ud): 0,3 kg → 300 g. null si la unidad no se conoce. */
export function normalizeUnit(quantity: number, unit: string): { quantity: number; unit: Unit } | null {
  const u = UNIT_ALIASES[unit.trim().toLowerCase().replace(/\.$/, '')]
  if (!u) return null
  // Redondeo a milésimas para que 0,3 × 1000 no dé 300,00000000000006.
  return { quantity: Math.round(quantity * u.factor * 1000) / 1000, unit: u.unit }
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' }

/** "1500 g" → "1,5 kg"; "0,5 ud" → "½ ud"; cantidades sin definir → "al gusto". */
export function formatQuantity(quantity: number | null, unit: Unit | null): string {
  if (quantity === null || unit === null) return 'al gusto'
  const n = (q: number) => q.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  if (unit === 'ud') {
    const whole = Math.floor(quantity)
    const frac = FRACTIONS[String(Math.round((quantity - whole) * 100) / 100)]
    if (frac) return `${whole || ''}${frac} ud`
  }
  if (unit === 'g' && quantity >= 1000) return `${n(quantity / 1000)} kg`
  if (unit === 'ml' && quantity >= 1000) return `${n(quantity / 1000)} l`
  return `${n(quantity)} ${unit}`
}

/** La sección escrita de cualquier forma («despensa», «Fruta y Verdura») → la del catálogo. */
export function parseSection(text: string): Section | null {
  const key = ingredientKey(text)
  if (!key) return 'Otros'
  return SECTIONS.find((s) => ingredientKey(s) === key) ?? null
}

// ── datos/recetas.csv ──────────────────────────────────────────────────────────

export const RECIPE_COLUMNS = ['plato', 'ingrediente', 'cantidad', 'unidad', 'seccion', 'basico', 'nota'] as const

export type RecipeRow = {
  line: number
  dishId: string
  dishName: string
  ingredient: { name: string; key: string; section: Section; isBasic: boolean }
  quantity: number | null
  unit: Unit | null
  note: string | null
}
export type RecipeError = { line: number; messages: string[] }
export type RecipeCsv = { rows: RecipeRow[]; errors: RecipeError[] }

type DishRef = { id: string; name: string; active: boolean }

/**
 * Lee el CSV de recetas: plato;ingrediente;cantidad;unidad;seccion;basico;nota (separador ;, coma decimal).
 * Unidad vacía con nota «al gusto…» = cantidad sin definir. Los platos se emparejan por nombre normalizado.
 */
export function validateRecipeCsv(text: string, dishes: DishRef[]): RecipeCsv {
  const table = parseCsv(text)
  const header = (table[0] ?? []).map((h) => ingredientKey(h))
  const missing = RECIPE_COLUMNS.filter((c) => !header.includes(c) && c !== 'nota')
  if (missing.length) return { rows: [], errors: [{ line: 1, messages: [`Faltan columnas en la cabecera: ${missing.join(', ')}.`] }] }
  const col = (cells: string[], name: (typeof RECIPE_COLUMNS)[number]) => {
    const i = header.indexOf(name)
    return i === -1 ? '' : (cells[i] ?? '').trim()
  }

  const byName = new Map(dishes.map((d) => [ingredientKey(d.name), d]))
  const seen = new Map<string, number>() // plato|ingrediente → fila
  const rows: RecipeRow[] = []
  const errors: RecipeError[] = []

  table.slice(1).forEach((cells, i) => {
    const line = i + 2
    if (cells.every((c) => c.trim() === '')) return
    const msgs: string[] = []
    const dishText = cleanName(col(cells, 'plato'))
    const name = cleanName(col(cells, 'ingrediente'))
    const qtyText = col(cells, 'cantidad')
    const unitText = col(cells, 'unidad')
    const note = col(cells, 'nota') || null
    const basic = ingredientKey(col(cells, 'basico'))
    const section = parseSection(col(cells, 'seccion'))

    const dish = byName.get(ingredientKey(dishText))
    if (!dishText) msgs.push('falta el plato')
    else if (!dish) msgs.push(`no hay ningún plato «${dishText}»`)
    else if (!dish.active) msgs.push(`el plato «${dish.name}» está desactivado`)
    if (!name) msgs.push('falta el ingrediente')
    if (!section) msgs.push(`sección no válida: «${col(cells, 'seccion')}» (${SECTIONS.join(', ')})`)
    if (!['', 'si', 'no'].includes(basic)) msgs.push(`«basico» no válido: «${col(cells, 'basico')}» (si o no)`)

    let quantity: number | null = null
    let unit: Unit | null = null
    if (!qtyText && !unitText) {
      if (!note || !ingredientKey(note).startsWith('al gusto'))
        msgs.push('sin cantidad ni unidad: si es «al gusto», ponlo al principio de la nota')
    } else if (!unitText) msgs.push('falta la unidad (g, ml o ud)')
    else if (!qtyText) msgs.push('falta la cantidad')
    else {
      const q = parseQuantity(qtyText)
      const u = q === null ? null : normalizeUnit(q, unitText)
      if (q === null) msgs.push(`cantidad no válida: «${qtyText}» (mayor que 0, con coma decimal)`)
      else if (!u) msgs.push(`unidad no válida: «${unitText}» (g, ml o ud)`)
      else ({ quantity, unit } = u)
    }

    // Solo cuentan como «ya está» las filas válidas.
    if (dish && name && !msgs.length) {
      const k = `${dish.id}|${ingredientKey(name)}`
      const prev = seen.get(k)
      if (prev) msgs.push(`ingrediente repetido en el plato (ya está en la fila ${prev})`)
      else seen.set(k, line)
    }

    if (msgs.length || !dish || !section) {
      errors.push({ line, messages: msgs })
      return
    }
    rows.push({
      line,
      dishId: dish.id,
      dishName: dish.name,
      ingredient: { name, key: ingredientKey(name), section, isBasic: basic === 'si' },
      quantity,
      unit,
      note,
    })
  })
  return { rows, errors }
}

export type RecipeImportPlan = {
  /** Ingredientes que no existen todavía (uno por nombre normalizado, con los datos de su primera fila). */
  newIngredients: { name: string; name_norm: string; section: Section; is_basic: boolean }[]
  /** Platos pendientes cuya composición se sustituye por la del CSV. */
  dishIds: string[]
  /** Filas que se guardan (las de platos pendientes). */
  rows: RecipeRow[]
  /** Platos ya revisados: no se tocan. */
  reviewed: string[]
}

/** Qué hará la importación. Nunca toca platos revisados; los ingredientes existentes conservan sus datos. */
export function planRecipeImport(
  rows: RecipeRow[],
  existing: Pick<Ingredient, 'name_norm'>[],
  status: Map<string, IngredientsStatus>,
): RecipeImportPlan {
  const known = new Set(existing.map((i) => i.name_norm))
  const plan: RecipeImportPlan = { newIngredients: [], dishIds: [], rows: [], reviewed: [] }
  for (const r of rows) {
    if (status.get(r.dishId) === 'revisado') {
      if (!plan.reviewed.includes(r.dishName)) plan.reviewed.push(r.dishName)
      continue
    }
    if (!plan.dishIds.includes(r.dishId)) plan.dishIds.push(r.dishId)
    plan.rows.push(r)
    if (!known.has(r.ingredient.key)) {
      known.add(r.ingredient.key)
      plan.newIngredients.push({ name: r.ingredient.name, name_norm: r.ingredient.key, section: r.ingredient.section, is_basic: r.ingredient.isBasic })
    }
  }
  return plan
}

// ── Ficha y editor del plato ────────────────────────────────────────────────────

/** Pasos de «Cómo se hace»: uno por línea, sin vacías ni la numeración que se haya escrito a mano. */
export function recipeSteps(text: string | null): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\d+\s*[.)-]\s*/, '').trim())
    .filter(Boolean)
}

/** En cuántos platos sale cada ingrediente (para el buscador de «Añadir ingrediente»). */
export function usageCounts(links: Pick<DishIngredient, 'ingredient_id'>[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const l of links) counts.set(l.ingredient_id, (counts.get(l.ingredient_id) ?? 0) + 1)
  return counts
}

/** Una fila del editor: `id` si ya estaba guardada; `qty` tal como se escribe; unit null = al gusto. */
export type DraftRow = { id?: string; ingredientId: string; qty: string; unit: Unit | null; note: string | null }

export const draftRow = (l: DishIngredient): DraftRow => ({
  id: l.id,
  ingredientId: l.ingredient_id,
  qty: l.quantity === null ? '' : l.quantity.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false }),
  unit: l.quantity === null ? null : l.unit,
  note: l.note,
})

export type RecipeChanges = {
  inserts: { ingredientId: string; quantity: number | null; unit: Unit | null; note: string | null }[]
  updates: { id: string; quantity: number | null; unit: Unit | null }[]
  deletes: string[]
  /** Filas con la cantidad mal escrita (por id de ingrediente). */
  invalid: string[]
}

/** Qué guardar al pulsar «Guardar» en el editor: comparado con lo que había. */
export function recipeChanges(saved: DishIngredient[], draft: DraftRow[]): RecipeChanges {
  const out: RecipeChanges = { inserts: [], updates: [], deletes: [], invalid: [] }
  const kept = new Set<string>()
  for (const row of draft) {
    let quantity: number | null = null
    let unit: Unit | null = null
    if (row.unit !== null) {
      quantity = parseQuantity(row.qty)
      unit = row.unit
      if (quantity === null) {
        out.invalid.push(row.ingredientId)
        continue
      }
    }
    if (!row.id) {
      out.inserts.push({ ingredientId: row.ingredientId, quantity, unit, note: row.note })
      continue
    }
    kept.add(row.id)
    const before = saved.find((l) => l.id === row.id)
    const beforeUnit = before?.quantity === null ? null : (before?.unit ?? null)
    if (!before || before.quantity !== quantity || beforeUnit !== unit) out.updates.push({ id: row.id, quantity, unit })
  }
  out.deletes = saved.filter((l) => !kept.has(l.id) && !draft.some((r) => r.id === l.id)).map((l) => l.id)
  return out
}
