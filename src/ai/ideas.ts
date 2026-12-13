// «Ideas con IA» (docs/mockup/ia/): lo que se pide, el texto para la IA y la comprobación de su respuesta.
// Funciones puras, sin Supabase ni React: las usan el servidor (server/ideas.ts) y las pantallas.
import {
  CARBS,
  EFFORTS,
  PROTEINS,
  SLOT_FITS,
  cleanName,
  dishCategory,
  normalizeName,
  searchKey,
  type Carb,
  type Category,
  type DishRole,
  type Effort,
  type Heaviness,
  type Preference,
  type Protein,
  type SlotFit,
  type VegLevel,
} from '../lib/catalog'
import { SECTIONS, ingredientKey, normalizeUnit, type Ingredient, type Section, type Unit } from '../lib/recipes'

// ── Lo que se pide (pantalla «Pedir ideas») ─────────────────────────────────────

export const PROTEIN_GROUPS = ['legumbre', 'pescado', 'ave', 'carne', 'huevo', 'verdura'] as const
export type ProteinGroup = (typeof PROTEIN_GROUPS)[number]
export const PROTEIN_GROUP_LABEL: Record<ProteinGroup, string> = {
  legumbre: 'Legumbre',
  pescado: 'Pescado',
  ave: 'Ave',
  carne: 'Carne',
  huevo: 'Huevo',
  verdura: 'Verdura',
}

export type IdeaRequest = {
  slot: 'comida' | 'cena' | null
  effort: Effort | null
  heaviness: 'ligero' | 'contundente' | null
  proteins: ProteinGroup[]
  /** «Tengo en casa». */
  atHome: string[]
  /** Ids de platos vuestros en los que inspirarse. */
  inspiredBy: string[]
  /** «Hoy nos apetece…». */
  wish: string
  /** Nombres ya propuestos o descartados: «Otras ideas» no los repite. */
  avoid: string[]
  /** «Más ideas parecidas» a esta propuesta. */
  similarTo: string | null
}

export const EMPTY_REQUEST: IdeaRequest = {
  slot: null,
  effort: null,
  heaviness: null,
  proteins: [],
  atHome: [],
  inspiredBy: [],
  wish: '',
  avoid: [],
  similarTo: null,
}

export const LIMITS = { atHome: 10, inspiredBy: 3, wish: 300, avoid: 40, item: 60 } as const

const text = (v: unknown, max: number) => (typeof v === 'string' ? cleanName(v).slice(0, max) : '')
const list = (v: unknown, max: number, itemMax: number = LIMITS.item) =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, itemMax)).filter(Boolean))].slice(0, max) : []
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | null =>
  options.includes(v as T) ? (v as T) : null

/** Lo que llega del móvil, limpio y con límites (el servidor no se fía del cliente). */
export function sanitizeRequest(raw: unknown): IdeaRequest {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    slot: oneOf(r.slot, ['comida', 'cena'] as const),
    effort: oneOf(r.effort, EFFORTS),
    heaviness: oneOf(r.heaviness, ['ligero', 'contundente'] as const),
    proteins: (Array.isArray(r.proteins) ? r.proteins : []).filter((p): p is ProteinGroup =>
      PROTEIN_GROUPS.includes(p as ProteinGroup),
    ).filter((p, i, a) => a.indexOf(p) === i),
    atHome: list(r.atHome, LIMITS.atHome),
    inspiredBy: list(r.inspiredBy, LIMITS.inspiredBy, 40),
    wish: typeof r.wish === 'string' ? r.wish.trim().replace(/\s+/g, ' ').slice(0, LIMITS.wish) : '',
    avoid: list(r.avoid, LIMITS.avoid, 120),
    similarTo: text(r.similarTo, 120) || null,
  }
}

/** Resumen de lo pedido, en chips (pantalla «Pensando platos…»). */
export function askedChips(req: IdeaRequest, dishName: (id: string) => string | undefined): string[] {
  const out: string[] = []
  if (req.similarTo) out.push(`Parecido a «${req.similarTo}»`)
  if (req.slot) out.push(req.slot === 'comida' ? 'Comida' : 'Cena')
  if (req.effort) out.push(EFFORT_TEXT[req.effort])
  if (req.heaviness) out.push(req.heaviness === 'ligero' ? 'Ligero' : 'Contundente')
  for (const p of req.proteins) out.push(PROTEIN_GROUP_LABEL[p])
  for (const a of req.atHome) out.push(`Con ${a.toLowerCase()}`)
  for (const id of req.inspiredBy) {
    const name = dishName(id)
    if (name) out.push(`Como «${name}»`)
  }
  if (req.wish) out.push(req.wish.length > 40 ? `${req.wish.slice(0, 38)}…` : req.wish)
  return out
}

const EFFORT_TEXT: Record<Effort, string> = { rapido: 'Rápido', normal: 'Normal', elaborado: 'Elaborado' }

// ── Gustos del hogar (Ajustes → Gustos para la IA) ──────────────────────────────

export type AiPreferences = {
  dislikes: string[]
  allergies: string[]
  cooking_for_two: boolean
  tupper: boolean
  air_fryer: boolean
  notes: string | null
}

export const DEFAULT_PREFERENCES: AiPreferences = {
  dislikes: [],
  allergies: [],
  cooking_for_two: true,
  tupper: false,
  air_fryer: false,
  notes: null,
}

// ── Texto para la IA ───────────────────────────────────────────────────────────

/** Lo mínimo de cada plato guardado: nombre y clasificación. Nada personal. */
export type DishSummary = {
  id: string
  name: string
  slot_fit: SlotFit
  carb: Carb
  protein: Protein
  veg_level: number
  heaviness: number
  effort: Effort
  preference: number
}

const GROUP_PROTEINS: Record<ProteinGroup, string> = {
  legumbre: 'legumbre',
  pescado: 'pescado_blanco, pescado_azul o marisco',
  ave: 'carne_blanca',
  carne: 'carne_roja o procesada',
  huevo: 'huevo',
  verdura: 'verdura como protagonista (protein ninguna o vegetal, veg_level 2)',
}

const EXAMPLE = {
  ideas: [
    {
      name: 'Bowl de garbanzos asados con feta y espinacas',
      why: 'Vuestro poke, versión legumbre.',
      minutes: 25,
      slot_fit: 'comida',
      carb: 'legumbre',
      protein: 'legumbre',
      veg_level: 2,
      heaviness: 1,
      effort: 'normal',
      main_ingredient: 'garbanzo',
      tags: ['tupper'],
      ingredients: [
        { name: 'Garbanzos cocidos', quantity: 400, unit: 'g', section: 'Despensa' },
        { name: 'Pepino', quantity: 1, unit: 'ud', section: 'Fruta y verdura' },
        { name: 'Comino', quantity: null, unit: null, section: 'Despensa' },
      ],
      steps: ['Escurre los garbanzos y ásalos 20 min a 200 °C con aceite y comino.', 'Monta el bowl.'],
    },
  ],
}

export const IDEAS_PER_REQUEST = 4

/** Reglas de cada campo del json: las mismas para ideas e importaciones (src/ai/importRecipe.ts). */
export const FIELD_RULES = [
  'Reglas de los campos:',
  `- slot_fit: ${SLOT_FITS.join(', ')}. carb (hidrato principal): ${CARBS.join(', ')}.`,
  `- protein (UNA dominante): ${PROTEINS.join(', ')}. Las legumbres llevan carb y protein "legumbre".`,
  '- veg_level: 0 sin verdura, 1 guarnición, 2 protagonista. heaviness: 1 ligero, 2 medio, 3 contundente.',
  `- effort: ${EFFORTS.join(', ')} (rapido = menos de 20 minutos). minutes: tiempo total aproximado.`,
  '- main_ingredient: el ingrediente principal en minúsculas y singular ("pollo", "lenteja", "merluza").',
  '- tags: 0 a 3 palabras en minúsculas ("tupper", "horno", "invierno").',
  '- why: una frase corta (máximo 12 palabras) que diga por qué les puede gustar, citando un plato suyo si encaja.',
  '- ingredients: cantidades para 2 raciones. unit solo "g", "ml" o "ud"; para sal, aceite o especias al gusto, quantity y unit null.',
  `- section: ${SECTIONS.join(', ')}.`,
  '- steps: de 3 a 7 pasos cortos, en imperativo.',
]
export const IDEA_EXAMPLE = EXAMPLE.ideas[0]

/** Mensajes para el modelo: instrucciones fijas (system) y lo de hoy (user). */
export function buildMessages(req: IdeaRequest, dishes: DishSummary[], prefs: AiPreferences) {
  const system = [
    'Eres el asistente de cocina de una pareja en España que organiza su menú semanal de comidas y cenas.',
    `Propón ${IDEAS_PER_REQUEST} platos NUEVOS, caseros y realistas, que encajen con sus gustos y con lo que piden hoy.`,
    'Ingredientes fáciles de encontrar en un supermercado español (Mercadona). Nombres de platos en español de España, sin marcas.',
    'Responde SOLO con un objeto json con la clave "ideas", con este formato exacto:',
    JSON.stringify(EXAMPLE),
    ...FIELD_RULES,
    'No repitas platos que ya tienen ni los de la lista de evitar. Nunca uses ingredientes de la lista de alergias ni de lo que no les gusta.',
  ].join('\n')

  const fav = dishes.filter((d) => d.preference >= 2)
  const lines: string[] = []
  lines.push('Sus platos guardados (nombre · cuándo · proteína · hidrato; ★ = les encanta):')
  for (const d of dishes) {
    lines.push(`- ${d.name} · ${d.slot_fit} · ${d.protein} · ${d.carb}${d.preference >= 2 ? ' ★' : ''}`)
  }
  if (!fav.length) lines.push('(No han marcado favoritos.)')

  const p: string[] = []
  if (prefs.dislikes.length) p.push(`No les gusta: ${prefs.dislikes.join(', ')}.`)
  if (prefs.allergies.length) p.push(`Alergias e intolerancias (prohibido): ${prefs.allergies.join(', ')}.`)
  if (prefs.cooking_for_two) p.push('Cocinan para 2.')
  if (prefs.tupper) p.push('Les viene bien que se pueda llevar en tupper.')
  if (prefs.air_fryer) p.push('Tienen freidora de aire.')
  if (prefs.notes) p.push(`Notas: ${prefs.notes}`)
  if (p.length) lines.push('', 'Sus gustos:', ...p)

  const want: string[] = []
  if (req.similarTo) want.push(`Ideas parecidas a «${req.similarTo}», pero distintas entre sí.`)
  if (req.slot) want.push(`Para la ${req.slot} (slot_fit "${req.slot}" o "ambas").`)
  if (req.effort) want.push(`Esfuerzo: ${req.effort}.`)
  if (req.heaviness) want.push(req.heaviness === 'ligero' ? 'Ligeros (heaviness 1).' : 'Contundentes (heaviness 3).')
  if (req.proteins.length) want.push(`Proteína: ${req.proteins.map((g) => GROUP_PROTEINS[g]).join('; o ')}.`)
  if (req.atHome.length) want.push(`Tienen en casa y quieren aprovechar: ${req.atHome.join(', ')}.`)
  const inspired = req.inspiredBy.map((id) => dishes.find((d) => d.id === id)?.name).filter(Boolean)
  if (inspired.length) want.push(`Inspirados en sus platos: ${inspired.join(', ')}.`)
  if (req.wish) want.push(`Hoy les apetece: ${req.wish}`)
  lines.push('', 'Lo que piden hoy:', ...(want.length ? want : ['Sorpréndelos, con variedad.']))
  if (req.avoid.length) lines.push('', `Evita estos, ya los han visto: ${req.avoid.join(' | ')}.`)
  lines.push('', `Devuelve el json con ${IDEAS_PER_REQUEST} ideas.`)
  return { system, user: lines.join('\n') }
}

// ── Respuesta de la IA ─────────────────────────────────────────────────────────

export type IdeaIngredient = { name: string; quantity: number | null; unit: Unit | null; section: Section }

export type Idea = {
  name: string
  why: string
  minutes: number | null
  slot_fit: SlotFit
  carb: Carb
  protein: Protein
  veg_level: VegLevel
  heaviness: Heaviness
  effort: Effort
  main_ingredient: string
  tags: string[]
  preference: Preference
  ingredients: IdeaIngredient[]
  steps: string[]
  /** «postre» solo en recetas importadas (galletas, bizcochos…): se guarda en el recetario, fuera del menú. */
  role: IdeaRole
  /** Solo en recetas importadas: de dónde viene («tiktok.com/@x/video/1»); va a las notas del plato. */
  source?: string | null
}

export const IDEA_ROLES = ['plato', 'postre'] as const
export type IdeaRole = (typeof IDEA_ROLES)[number]

export class BadIdeasError extends Error {}

const int = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : null
}

/** Esfuerzo a partir de los minutos («rápido» = menos de 20 min); sin minutos, el que diga la IA. */
export function effortFromMinutes(minutes: number | null, fallback: Effort): Effort {
  if (minutes === null) return fallback
  if (minutes < 20) return 'rapido'
  return minutes <= 45 ? 'normal' : 'elaborado'
}

export function parseIngredient(raw: unknown): IdeaIngredient | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = text(r.name, 60)
  if (!name) return null
  const section = oneOf(r.section, SECTIONS) ?? 'Otros'
  const q = typeof r.quantity === 'string' ? Number(r.quantity.replace(',', '.')) : r.quantity
  if (typeof q !== 'number' || !Number.isFinite(q) || q <= 0 || typeof r.unit !== 'string') {
    return { name, quantity: null, unit: null, section }
  }
  const n = normalizeUnit(q, r.unit)
  return n ? { name, quantity: n.quantity, unit: n.unit, section } : { name, quantity: null, unit: null, section }
}

function parseIdea(raw: unknown): Idea | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = text(r.name, 80)
  const slot_fit = oneOf(r.slot_fit, SLOT_FITS)
  const carb = oneOf(r.carb, CARBS)
  const protein = oneOf(r.protein, PROTEINS)
  const veg_level = int(r.veg_level, 0, 2) as VegLevel | null
  const heaviness = int(r.heaviness, 1, 3) as Heaviness | null
  const main_ingredient = text(r.main_ingredient, 40).toLowerCase()
  if (name.length < 3 || !slot_fit || !carb || !protein || veg_level === null || heaviness === null || !main_ingredient) {
    return null
  }
  const minutes = int(r.minutes, 1, 600)
  const ingredients: IdeaIngredient[] = []
  const seen = new Set<string>()
  for (const i of Array.isArray(r.ingredients) ? r.ingredients : []) {
    const ing = parseIngredient(i)
    if (ing && !seen.has(searchKey(ing.name))) {
      seen.add(searchKey(ing.name))
      ingredients.push(ing)
    }
  }
  const steps = (Array.isArray(r.steps) ? r.steps : [])
    .map((s) => (typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, 400) : ''))
    .filter(Boolean)
    .slice(0, 12)
  if (!ingredients.length || !steps.length) return null
  return {
    name,
    why: text(r.why, 140),
    minutes,
    slot_fit,
    carb,
    protein,
    veg_level,
    heaviness,
    effort: effortFromMinutes(minutes, oneOf(r.effort, EFFORTS) ?? 'normal'),
    main_ingredient,
    tags: [...new Set(list(r.tags, 6, 20).map((t) => t.toLowerCase()))].slice(0, 3),
    preference: 1,
    role: oneOf(r.role, IDEA_ROLES) ?? 'plato',
    ingredients: ingredients.slice(0, 20),
    steps,
  }
}

/**
 * Lee la respuesta de la IA: solo ideas completas y con valores válidos, sin repetir entre sí ni con los
 * platos que ya tenéis. Lanza BadIdeasError si no queda ninguna.
 */
export function parseIdeas(content: string, existingNames: string[]): { ideas: Idea[]; dropped: number } {
  let data: unknown
  try {
    data = JSON.parse(content)
  } catch {
    throw new BadIdeasError('La respuesta no es JSON')
  }
  const raw = data && typeof data === 'object' ? (data as { ideas?: unknown }).ideas : undefined
  if (!Array.isArray(raw)) throw new BadIdeasError('Falta la lista de ideas')
  const taken = new Set(existingNames.map(normalizeName))
  const ideas: Idea[] = []
  for (const r of raw.slice(0, 8)) {
    const idea = parseIdea(r)
    if (!idea || taken.has(normalizeName(idea.name))) continue
    taken.add(normalizeName(idea.name))
    ideas.push(idea)
  }
  if (!ideas.length) throw new BadIdeasError('Ninguna idea válida')
  return { ideas, dropped: raw.length - ideas.length }
}

// ── Alergias ───────────────────────────────────────────────────────────────────

/** Alergias que aparecen en el nombre o los ingredientes de una idea (la app avisa aunque la IA no). */
export function allergyHits(idea: Pick<Idea, 'name' | 'ingredients'>, allergies: string[]): string[] {
  const haystack = [idea.name, ...idea.ingredients.map((i) => i.name)].map(searchKey)
  return allergies.filter((a) => {
    const k = searchKey(a)
    if (!k) return false
    // El plural con -s/-es ya lo cubre includes(); «nuez» también busca «nueces».
    const variants = k.endsWith('z') ? [k, `${k.slice(0, -1)}ces`] : [k]
    return haystack.some((h) => variants.some((v) => h.includes(v)))
  })
}

// ── Guardar una idea como plato ─────────────────────────────────────────────────

type KnownIngredient = Pick<Ingredient, 'id' | 'name_norm' | 'aliases'>

/** Ingrediente que ya tenéis con ese nombre (o alias, o en singular); null si es nuevo. */
export function matchIngredient(name: string, known: KnownIngredient[]): string | null {
  const k = ingredientKey(name)
  const singular = k.replace(/(es|s)$/, '')
  for (const i of known) {
    const keys = [i.name_norm, ...i.aliases.map(ingredientKey)]
    if (keys.includes(k) || keys.includes(singular)) return i.id
  }
  return null
}

/** Pasos tal cual los deja la revisión: cada uno en una línea, sin los que se han quedado vacíos. */
export const cleanSteps = (steps: string[]): string[] => steps.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)

/** Datos para save_ai_dish (migración 0019): plato, pasos e ingredientes con id si ya existen. */
export function ideaToSave(idea: Idea, known: KnownIngredient[]) {
  return {
    dish: {
      name: cleanName(idea.name),
      slot_fit: idea.slot_fit,
      carb: idea.carb,
      protein: idea.protein,
      veg_level: idea.veg_level,
      heaviness: idea.heaviness,
      effort: idea.effort,
      main_ingredient: idea.main_ingredient,
      tags: idea.tags,
      preference: idea.preference,
      role: idea.role,
      notes: [idea.minutes !== null ? `Unos ${idea.minutes} min.` : '', idea.source ? `Receta de ${idea.source}` : '']
        .filter(Boolean)
        .join(' · ') || null,
    },
    steps: cleanSteps(idea.steps).join('\n'),
    ingredients: idea.ingredients.map((i) => ({
      ingredient_id: matchIngredient(i.name, known),
      name: cleanName(i.name),
      name_norm: ingredientKey(i.name),
      section: i.section,
      quantity: i.quantity,
      unit: i.quantity === null ? null : i.unit,
    })),
  }
}

/** Categoría de color de una idea (iconos y etiquetas). */
export const ideaCategory = (idea: Pick<Idea, 'protein' | 'veg_level'> & { role?: DishRole }): Category =>
  dishCategory(idea.protein, idea.veg_level, idea.role)

/** Cuánto tarda, para las etiquetas de la propuesta. */
export const minutesLabel = (idea: Pick<Idea, 'minutes' | 'effort'>) =>
  idea.minutes !== null ? `${idea.minutes} min` : EFFORT_TEXT[idea.effort]
