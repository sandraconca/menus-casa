// Estado del formulario de plato y su conversión a/desde los datos guardados.
// La proteína se elige en dos pasos: categoría (9 botones) y, para Pescado y Otro, el subtipo.

import {
  cleanName,
  dishCategory,
  type Carb,
  type Category,
  type DishRole,
  type DishFields,
  type Effort,
  type Heaviness,
  type Preference,
  type Protein,
  type SlotFit,
  type VegLevel,
} from './catalog'

export type DishForm = {
  name: string
  slot_fit: SlotFit
  category: Category | null
  protein: Protein | null
  carb: Carb | null
  veg_level: VegLevel
  heaviness: Heaviness
  main_ingredient: string
  effort: Effort
  tags: string // texto libre separado por comas
  preference: Preference
  notes: string
  role: DishRole
}

export const FISH_OPTIONS = [
  { value: 'pescado_blanco', label: 'Blanco' },
  { value: 'pescado_azul', label: 'Azul' },
  { value: 'marisco', label: 'Marisco' },
] as const satisfies readonly { value: Protein; label: string }[]

export const OTHER_OPTIONS = [
  { value: 'vegetal', label: 'Vegetal' },
  { value: 'ninguna', label: 'Ninguna' },
] as const satisfies readonly { value: Protein; label: string }[]

// Proteína que corresponde a cada categoría al pulsarla (las de dos pasos usan su valor por defecto).
const CATEGORY_PROTEIN: Record<Category, Protein> = {
  pescado: 'pescado_blanco',
  carne: 'carne_roja',
  ave: 'carne_blanca',
  embutido: 'procesada',
  huevo: 'huevo',
  legumbre: 'legumbre',
  queso: 'lacteo',
  verdura: 'ninguna',
  otro: 'ninguna',
  postre: 'ninguna',
}

export function emptyForm(): DishForm {
  return {
    name: '',
    slot_fit: 'ambas',
    category: null,
    protein: null,
    carb: null,
    veg_level: 1,
    heaviness: 2,
    main_ingredient: '',
    effort: 'normal',
    tags: '',
    preference: 1,
    notes: '',
    role: 'plato',
  }
}

export function formFromDish(d: DishFields): DishForm {
  return {
    name: d.name,
    slot_fit: d.slot_fit,
    category: dishCategory(d.protein, d.veg_level),
    protein: d.protein,
    carb: d.carb,
    veg_level: d.veg_level,
    heaviness: d.heaviness,
    main_ingredient: d.main_ingredient,
    effort: d.effort,
    tags: d.tags.join(', '),
    preference: d.preference,
    notes: d.notes ?? '',
    role: d.role,
  }
}

/** Pulsar una categoría de proteína. "Verdura" pone además la verdura en Protagonista. */
export function selectCategory(form: DishForm, category: Category): DishForm {
  const next = { ...form, category, protein: CATEGORY_PROTEIN[category] }
  // Al volver a Pescado u Otro se conserva el subtipo que ya hubiera.
  if (category === 'pescado' && form.category === 'pescado' && form.protein) next.protein = form.protein
  if (category === 'otro' && form.category === 'otro' && form.protein) next.protein = form.protein
  if (category === 'verdura') next.veg_level = 2
  return next
}

/** Cambiar el nivel de verdura. Si era "Verdura" y baja de Protagonista, pasa a "Otro". */
export function selectVegLevel(form: DishForm, veg_level: VegLevel): DishForm {
  if (form.category === 'verdura' && veg_level < 2) {
    return { ...form, veg_level, category: 'otro', protein: 'ninguna' }
  }
  return { ...form, veg_level }
}

export function parseTags(text: string): string[] {
  const tags = text
    .split(/[,|]/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  return [...new Set(tags)]
}

export type FormResult = { ok: true; dish: DishFields } | { ok: false; errors: string[] }

/** Valida el formulario y devuelve los datos listos para guardar. */
export function dishFromForm(form: DishForm): FormResult {
  const errors: string[] = []
  const name = cleanName(form.name)
  const main = cleanName(form.main_ingredient).toLowerCase()
  if (!name) errors.push('Falta el nombre.')
  // Un postre no entra en el menú: no hace falta clasificarlo (se guardan valores neutros).
  if (form.role === 'postre') {
    if (!name) return { ok: false, errors }
    return {
      ok: true,
      dish: {
        name,
        slot_fit: form.slot_fit,
        carb: form.carb ?? 'ninguno',
        protein: form.protein ?? 'ninguna',
        veg_level: form.veg_level,
        heaviness: form.heaviness,
        effort: form.effort,
        main_ingredient: main || 'postre',
        tags: parseTags(form.tags),
        preference: form.preference,
        notes: form.notes.trim() || null,
        role: 'postre',
      },
    }
  }
  if (!form.protein) errors.push('Elige la proteína principal.')
  if (!form.carb) errors.push('Elige el hidrato.')
  if (!main) errors.push('Falta el ingrediente principal.')
  if (errors.length || !form.protein || !form.carb) return { ok: false, errors }
  return {
    ok: true,
    dish: {
      name,
      slot_fit: form.slot_fit,
      carb: form.carb,
      protein: form.protein,
      veg_level: form.veg_level,
      heaviness: form.heaviness,
      effort: form.effort,
      main_ingredient: main,
      tags: parseTags(form.tags),
      preference: form.preference,
      notes: form.notes.trim() || null,
      role: form.role,
    },
  }
}
