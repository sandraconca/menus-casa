// «Completar con IA» (Editar plato): a partir del nombre, las notas y los ingredientes que ya tiene un plato,
// la IA propone los pasos, los ingredientes que faltan y avisa de cantidades raras. Funciones puras: el
// servidor (server/complete.ts) llama a la IA y la pantalla aplica la propuesta al borrador.
import { BadIdeasError, parseIngredient, type IdeaIngredient } from './ideas'
import { SECTIONS, UNITS, type Unit } from '../lib/recipes'

export type DraftIngredient = { name: string; quantity: number | null; unit: Unit | null; note: string | null }

export type CompleteRequest = {
  name: string
  notes: string | null
  servings: number
  ingredients: DraftIngredient[]
  steps: string
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

/** Lo que manda la pantalla, recortado y validado (no se fía de nada). */
export function sanitizeComplete(raw: unknown): CompleteRequest | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = str(r.name, 120)
  if (name.length < 2) return null
  const servings = typeof r.servings === 'number' && Number.isInteger(r.servings) && r.servings > 0 && r.servings <= 12 ? r.servings : 2
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
    .slice(0, 40)
    .map((i): DraftIngredient | null => {
      if (!i || typeof i !== 'object') return null
      const x = i as Record<string, unknown>
      const n = str(x.name, 60)
      if (!n) return null
      const quantity = typeof x.quantity === 'number' && Number.isFinite(x.quantity) && x.quantity > 0 ? x.quantity : null
      const unit = quantity !== null && UNITS.includes(x.unit as Unit) ? (x.unit as Unit) : null
      return { name: n, quantity: unit ? quantity : null, unit, note: str(x.note, 120) || null }
    })
    .filter((i): i is DraftIngredient => i !== null)
  const steps = typeof r.steps === 'string' ? r.steps.trim().slice(0, 3000) : ''
  return { name, notes: str(r.notes, 500) || null, servings, ingredients, steps }
}

const EXAMPLE = {
  steps: ['Pica la cebolla y el pimiento.', 'Dora las albóndigas en una sartén con un poco de aceite y resérvalas.', 'Sofríe la verdura 10 min, añade el tomate y cocina 10 min más.', 'Vuelve a meter las albóndigas y cocina 10 min a fuego suave.'],
  add: [{ name: 'Tomate triturado', quantity: 400, unit: 'g', section: 'Despensa' }],
  check: [{ name: 'Albóndigas de cerdo', reason: '12 para 2 raciones es mucho; ¿quizá 8?' }],
}

export function buildCompleteMessages(req: CompleteRequest) {
  const system = [
    'Eres el asistente de cocina de una pareja en España. Completas la receta de un plato casero suyo.',
    'Respeta su plato: usa sus ingredientes y cantidades tal cual (son los que ellos compran). No cambies el plato ni lo conviertas en otro.',
    'Devuelve SOLO un objeto json con este formato exacto:',
    JSON.stringify(EXAMPLE),
    'Reglas:',
    '- steps: de 3 a 8 pasos cortos, en imperativo, en español de España, con tiempos y temperaturas cuando ayuden. Si ya tienen pasos, mejóralos sin cambiar lo que hacen.',
    '- add: SOLO ingredientes imprescindibles que faltan (los que menciona el nombre o las notas y no están, o sin los que el plato no sale). Si no falta nada, lista vacía. No añadas sal, aceite ni especias salvo que el plato no tenga sentido sin ellas.',
    `- add: cantidades para las raciones indicadas; unit solo "g", "ml" o "ud"; al gusto: quantity y unit null. section: ${SECTIONS.join(', ')}.`,
    '- check: solo cantidades que parezcan claramente erróneas para esas raciones, con una frase corta. Si todo cuadra, lista vacía.',
  ].join('\n')

  const lines = [`Plato: ${req.name}`, `Raciones: ${req.servings}`]
  if (req.notes) lines.push(`Sus notas: ${req.notes}`)
  if (req.ingredients.length) {
    lines.push('', 'Sus ingredientes:')
    for (const i of req.ingredients) {
      const amount = i.quantity !== null && i.unit ? `${i.quantity.toLocaleString('es-ES')} ${i.unit}` : 'al gusto'
      lines.push(`- ${i.name}: ${amount}${i.note ? ` (${i.note})` : ''}`)
    }
  } else {
    lines.push('', 'Aún no tiene ingredientes: propón en "add" los ingredientes completos del plato.')
  }
  if (req.steps) lines.push('', 'Sus pasos actuales:', req.steps)
  lines.push('', 'Devuelve el json.')
  return { system, user: lines.join('\n') }
}

export type Completion = { steps: string[]; add: IdeaIngredient[]; check: { name: string; reason: string }[] }

/** Lee la propuesta de la IA. BadIdeasError si no hay pasos válidos. */
export function parseCompletion(content: string, existing: string[] = []): Completion {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(content)
  } catch {
    throw new BadIdeasError('La respuesta no es JSON')
  }
  if (!data || typeof data !== 'object') throw new BadIdeasError('Respuesta vacía')
  const steps = (Array.isArray(data.steps) ? data.steps : [])
    .map((s) => str(s, 400).replace(/^\d+[.)]\s*/, ''))
    .filter(Boolean)
    .slice(0, 12)
  if (!steps.length) throw new BadIdeasError('Sin pasos')
  const have = new Set(existing.map((n) => n.toLowerCase()))
  const add: IdeaIngredient[] = []
  for (const raw of Array.isArray(data.add) ? data.add : []) {
    const ing = parseIngredient(raw)
    if (ing && !have.has(ing.name.toLowerCase())) {
      have.add(ing.name.toLowerCase())
      add.push(ing)
    }
  }
  const check = (Array.isArray(data.check) ? data.check : [])
    .map((c) => (c && typeof c === 'object' ? { name: str((c as Record<string, unknown>).name, 60), reason: str((c as Record<string, unknown>).reason, 160) } : null))
    .filter((c): c is { name: string; reason: string } => Boolean(c?.name && c.reason))
    .slice(0, 6)
  return { steps, add: add.slice(0, 15), check }
}
