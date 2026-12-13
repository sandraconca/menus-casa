// Catálogos de clasificación de un plato (docs/especificacion.md, sección 1) y sus textos en pantalla.

export const SLOT_FITS = ['comida', 'cena', 'ambas'] as const
export const CARBS = ['pasta', 'arroz', 'legumbre', 'patata', 'pan', 'otro_cereal', 'ninguno'] as const
export const PROTEINS = [
  'carne_blanca', 'carne_roja', 'procesada', 'pescado_blanco', 'pescado_azul',
  'marisco', 'huevo', 'legumbre', 'lacteo', 'vegetal', 'ninguna',
] as const
export const EFFORTS = ['rapido', 'normal', 'elaborado'] as const
/** «postre» (0020): solo recetario; nunca entra en el menú. */
export const DISH_ROLES = ['plato', 'acompanamiento', 'postre'] as const

export type SlotFit = (typeof SLOT_FITS)[number]
export type Carb = (typeof CARBS)[number]
export type Protein = (typeof PROTEINS)[number]
export type Effort = (typeof EFFORTS)[number]
export type DishRole = (typeof DISH_ROLES)[number]
export type VegLevel = 0 | 1 | 2
export type Heaviness = 1 | 2 | 3
export type Preference = 1 | 2 | 3

/** Datos de un plato tal como se guardan (sin id ni household_id). */
export type DishFields = {
  name: string
  slot_fit: SlotFit
  carb: Carb
  protein: Protein
  veg_level: VegLevel
  heaviness: Heaviness
  effort: Effort
  main_ingredient: string
  tags: string[]
  preference: Preference
  notes: string | null
  role: DishRole
}

/** `ingredients_status` y `servings_base`: ingredientes del plato (0010), se editan aparte de los demás datos. */
export type Dish = DishFields & {
  id: string
  active: boolean
  ingredients_status: 'pendiente' | 'revisado'
  servings_base: number
  /** «Cómo se hace» (0011): un paso por línea, o null. */
  recipe_steps: string | null
  /** Guardado desde «Ideas con IA» (0019); null en los demás. */
  ai_created_at?: string | null
}

export const SLOT_FIT_LABEL: Record<SlotFit, string> = { comida: 'Comida', cena: 'Cena', ambas: 'Las dos' }

export const CARB_LABEL: Record<Carb, string> = {
  pasta: 'Pasta',
  arroz: 'Arroz',
  legumbre: 'Legumbre',
  patata: 'Patata',
  pan: 'Pan',
  otro_cereal: 'Otro',
  ninguno: 'Sin hidrato',
}

export const EFFORT_LABEL: Record<Effort, string> = { rapido: 'Rápido', normal: 'Normal', elaborado: 'Elaborado' }
export const ROLE_LABEL: Record<DishRole, string> = { plato: 'Plato', acompanamiento: 'Acompañamiento', postre: 'Postre' }
export const VEG_LABEL: Record<VegLevel, string> = { 0: 'Nada', 1: 'Guarnición', 2: 'Protagonista' }
export const HEAVINESS_LABEL: Record<Heaviness, string> = { 1: 'Ligero', 2: 'Medio', 3: 'Contundente' }
export const PREFERENCE_LABEL: Record<Preference, string> = { 1: 'Normal', 2: 'Nos encanta', 3: 'Favorito' }

// Categorías de color de la interfaz: agrupan las proteínas (sección 1 de la especificación).
export const CATEGORIES = [
  'pescado', 'carne', 'ave', 'embutido', 'huevo', 'legumbre', 'queso', 'verdura', 'otro', 'postre',
] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABEL: Record<Category, string> = {
  pescado: 'Pescado',
  carne: 'Carne',
  ave: 'Ave',
  embutido: 'Embutido',
  huevo: 'Huevo',
  legumbre: 'Legumbre',
  queso: 'Queso',
  verdura: 'Verdura',
  otro: 'Otro',
  postre: 'Postre',
}

// Clases completas (Tailwind solo genera las que aparecen escritas literalmente).
export const CATEGORY_CLASS: Record<Category, string> = {
  pescado: 'bg-wash-pescado text-tag-pescado-ink',
  carne: 'bg-wash-carne text-tag-carne-ink',
  ave: 'bg-wash-ave text-tag-ave-ink',
  embutido: 'bg-wash-embutido text-tag-embutido-ink',
  huevo: 'bg-wash-huevo text-tag-huevo-ink',
  legumbre: 'bg-wash-legumbre text-tag-legumbre-ink',
  queso: 'bg-wash-queso text-tag-queso-ink',
  verdura: 'bg-wash-verdura text-tag-verdura-ink',
  otro: 'bg-wash-otro text-tag-otro-ink',
  postre: 'bg-wash-postre text-tag-postre-ink',
}

/**
 * Categoría de color de un plato. Verdura = proteína ninguna con verdura protagonista.
 * Los postres van aparte, sea cual sea su proteína.
 */
export function dishCategory(protein: Protein, vegLevel: number, role?: DishRole): Category {
  if (role === 'postre') return 'postre'
  switch (protein) {
    case 'pescado_blanco':
    case 'pescado_azul':
    case 'marisco':
      return 'pescado'
    case 'carne_roja':
      return 'carne'
    case 'carne_blanca':
      return 'ave'
    case 'procesada':
      return 'embutido'
    case 'huevo':
      return 'huevo'
    case 'legumbre':
      return 'legumbre'
    case 'lacteo':
      return 'queso'
    case 'ninguna':
      return vegLevel === 2 ? 'verdura' : 'otro'
    case 'vegetal':
      return 'otro'
  }
}

/** Nombre normalizado para comparar: sin espacios sobrantes y en minúsculas. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Nombre limpio para guardar: sin espacios sobrantes (respeta mayúsculas y tildes). */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** Clave de búsqueda: además ignora tildes ("albondigas" encuentra "Albóndigas"). */
export function searchKey(text: string): string {
  return normalizeName(text).normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Color de relleno de cada categoría (cuadrícula y barras del Historial). */
export const CATEGORY_FILL: Record<Category, string> = {
  pescado: 'bg-dot-pescado',
  carne: 'bg-dot-carne',
  ave: 'bg-dot-ave',
  embutido: 'bg-dot-embutido',
  huevo: 'bg-dot-huevo',
  legumbre: 'bg-dot-legumbre',
  queso: 'bg-dot-queso',
  verdura: 'bg-dot-verdura',
  otro: 'bg-dot-otro',
  postre: 'bg-dot-postre',
}
