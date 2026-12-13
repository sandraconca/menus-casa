// Datos de ejemplo de la demo, creados en el navegador la primera vez: los platos y recetas de
// datos/*.csv, la muestra del catálogo de Mercadona, cuatro semanas pasadas y la actual generadas con el
// mismo generador de la app, y una Próxima compra a medias. Todo con fechas relativas a hoy.
import platosCsv from '../../datos/platos.csv?raw'
import recetasCsv from '../../datos/recetas.csv?raw'
import muestraJson from '../../datos/muestra-catalogo.json?raw'
import { DEFAULT_RULES, generateWeek, type HistoryEntry, type Rule, type Slot } from '../generator'
import type { Dish } from '../lib/catalog'
import { validateDishCsv } from '../lib/csv'
import { textKey } from '../lib/purchaseList'
import { ingredientKey, validateRecipeCsv, type Section } from '../lib/recipes'
import { addDays, isoDate, mondayOf, newWeekSlots, type DefaultSlot } from '../lib/week'
import { referenceUnit, searchText } from '../mercadona/adapter'
import { DEMO_HOUSEHOLD as H, DEMO_USER } from './flag'

export type Tables = Record<string, Record<string, unknown>[]>

type MuestraItem = {
  ingredient: string
  product: {
    id: string
    name: string
    brand: string | null
    category: string | null
    shareUrl: string | null
    format: {
      packaging: string | null
      sellingMethod: 'envase' | 'granel'
      size: number | null
      sizeFormat: string | null
      approxSize: boolean
      isPack: boolean
      packSize: number | null
      totalUnits: number | null
      drainedWeight: number | null
      minAmount: number | null
      step: number | null
    }
    usable: { quantity: number | null; unit: 'g' | 'ml' | 'ud' | null; basis: 'contenido' | 'escurrido' | 'aproximado' | null }
    price: { packPrice: number | null; referencePrice: number | null; referenceFormat: string | null; bulkPrice: number | null }
    availability: { published: boolean; unavailableFrom: string | null; unavailableWeekdays: number[] }
    photos: { thumbnail: string | null; regular: string | null }
  } | null
}

const CONTEXT = 'datania'

/** Sección del súper de cada producto de la muestra (por el ingrediente al que se asoció). */
const PRODUCT_SECTION: Record<string, Section> = {
  Macarrones: 'Despensa',
  'Arroz basmati': 'Despensa',
  Huevos: 'Refrigerados',
  Cebolla: 'Fruta y verdura',
  'Pimiento rojo': 'Fruta y verdura',
  Aguacate: 'Fruta y verdura',
  'Tomate cherry': 'Fruta y verdura',
  Patatas: 'Fruta y verdura',
  'Albóndigas de cerdo': 'Carne y pescado',
  'Pechuga de pollo': 'Carne y pescado',
  'Carne picada mixta': 'Carne y pescado',
  'Salmón fresco': 'Carne y pescado',
  'Atún al natural': 'Despensa',
  'Garbanzo cocido': 'Despensa',
  'Tomate triturado': 'Despensa',
  'Queso feta': 'Refrigerados',
  'Nata líquida para cocinar': 'Refrigerados',
  'Caldo de verduras': 'Despensa',
  Edamame: 'Congelados',
  'Arroz blanco congelado': 'Congelados',
  'Gambón crudo congelado': 'Congelados',
}

function catalog(priceDate: string) {
  const items = (JSON.parse(muestraJson) as { items: MuestraItem[] }).items
  const products = items.flatMap((item) => {
    const p = item.product
    if (!p) return []
    return [
      {
        ingredient: item.ingredient,
        row: {
          context: CONTEXT,
          id: p.id,
          name: p.name,
          brand: p.brand,
          category_id: 0,
          category: p.category,
          packaging: p.format.packaging,
          selling_method: p.format.sellingMethod,
          size: p.format.size,
          size_format: p.format.sizeFormat,
          approx_size: p.format.approxSize,
          is_pack: p.format.isPack,
          pack_size: p.format.packSize,
          total_units: p.format.totalUnits,
          drained_weight: p.format.drainedWeight,
          usable_qty: p.usable.quantity,
          usable_unit: p.usable.unit,
          usable_basis: p.usable.basis,
          min_amount: p.format.minAmount,
          step: p.format.step,
          pack_price: p.price.packPrice,
          reference_price: p.price.referencePrice,
          reference_unit: referenceUnit(p.price.referenceFormat),
          bulk_price: p.price.bulkPrice,
          published: p.availability.published,
          unavailable_from: p.availability.unavailableFrom,
          unavailable_weekdays: p.availability.unavailableWeekdays,
          thumbnail_url: p.photos.thumbnail,
          photo_url: p.photos.regular,
          share_url: p.shareUrl,
          search: searchText(p.name),
          price_date: priceDate,
          absent_since: null,
        },
      },
    ]
  })
  return products
}

export function seedDemo(now: Date): Tables {
  const today = isoDate(now)
  const thisWeek = mondayOf(today)
  const uuid = () => crypto.randomUUID()
  const at = (date: string) => `${date}T10:00:00.000Z`

  // Platos y recetas: los mismos CSV que se importan en la app real.
  const dishes: Dish[] = validateDishCsv(platosCsv).rows.map(({ dish }) => ({
    ...dish,
    id: uuid(),
    active: true,
    ingredients_status: 'pendiente',
    servings_base: 2,
    recipe_steps: null,
    ai_created_at: null,
  }))
  const recipe = validateRecipeCsv(recetasCsv, dishes)
  const ingredients = new Map<string, Record<string, unknown>>()
  const dishIngredients: Record<string, unknown>[] = []
  for (const r of recipe.rows) {
    let ing = ingredients.get(r.ingredient.key)
    if (!ing) {
      ing = { id: uuid(), household_id: H, name: r.ingredient.name, name_norm: r.ingredient.key, section: r.ingredient.section, is_basic: r.ingredient.isBasic, aliases: [] }
      ingredients.set(r.ingredient.key, ing)
    }
    if (dishIngredients.some((l) => l.dish_id === r.dishId && l.ingredient_id === ing.id)) continue
    dishIngredients.push({ id: uuid(), household_id: H, dish_id: r.dishId, ingredient_id: ing.id, quantity: r.quantity, unit: r.unit, note: r.note })
  }
  const withRecipe = new Set(dishIngredients.map((l) => l.dish_id))
  for (const d of dishes) if (withRecipe.has(d.id)) d.ingredients_status = 'revisado'

  // Un postre de ejemplo: está en el recetario, pero el generador no lo usa.
  const cookies: Dish = {
    id: uuid(), name: 'Galletas de avena y chocolate', slot_fit: 'ambas', carb: 'ninguno', protein: 'ninguna',
    veg_level: 0, heaviness: 2, effort: 'normal', main_ingredient: 'avena', tags: ['horno'], preference: 2,
    notes: 'Unos 30 min.', role: 'postre', active: true, ingredients_status: 'revisado', servings_base: 2,
    recipe_steps: 'Precalienta el horno a 180 °C.\nMezcla el plátano chafado con la avena y el huevo.\nAñade el chocolate troceado.\nHaz bolitas, aplánalas y hornea 12 minutos.',
    ai_created_at: null,
  }
  dishes.push(cookies)
  const cookieIngredients: [string, Section, number, string][] = [
    ['Copos de avena', 'Despensa', 120, 'g'],
    ['Plátano', 'Fruta y verdura', 2, 'ud'],
    ['Huevo', 'Refrigerados', 1, 'ud'],
    ['Chocolate negro', 'Despensa', 50, 'g'],
  ]
  for (const [name, section, quantity, unit] of cookieIngredients) {
    const key = ingredientKey(name)
    let ing = ingredients.get(key)
    if (!ing) {
      ing = { id: uuid(), household_id: H, name, name_norm: key, section, is_basic: false, aliases: [] }
      ingredients.set(key, ing)
    }
    dishIngredients.push({ id: uuid(), household_id: H, dish_id: cookies.id, ingredient_id: ing.id, quantity, unit, note: null })
  }

  const rules: (Rule & { id: string })[] = DEFAULT_RULES.map((r) => ({ ...r, id: uuid() }))
  // El sábado por la noche se cena fuera: así se ve la plantilla de la semana.
  const defaults: DefaultSlot[] = [{ weekday: 6, meal: 'cena', status: 'fuera' }]

  // Cuatro semanas pasadas y la actual, generadas en orden para que el historial cuente.
  const weeklyMenus: Record<string, unknown>[] = []
  const menuSlots: Record<string, unknown>[] = []
  const history: HistoryEntry[] = []
  for (let w = 4; w >= 0; w--) {
    const weekStart = addDays(thisWeek, -7 * w)
    const slots: Slot[] = newWeekSlots(weekStart, defaults, weekStart)
    const result = generateWeek({ dishes, rules, history: [...history], slots }, 1000 + w, { attempts: 40 })
    const menuId = uuid()
    weeklyMenus.push({ id: menuId, household_id: H, week_start: weekStart, seed: 1000 + w, score: result.score.total, created_at: at(weekStart) })
    for (const s of result.slots) {
      menuSlots.push({ id: uuid(), household_id: H, menu_id: menuId, date: s.date, meal: s.meal, status: s.status, dish_id: s.status === 'planificado' ? s.dishId : null, side_dish_id: s.status === 'planificado' ? (s.sideDishId ?? null) : null, locked: false })
      if (s.status === 'planificado' && s.dishId) history.push({ date: s.date, meal: s.meal, dishId: s.dishId })
    }
  }

  // Catálogo de ejemplo y productos elegidos para algunos ingredientes.
  const priceDate = (JSON.parse(muestraJson) as { source?: { date?: string } }).source?.date ?? today
  const products = catalog(priceDate)
  const householdProducts = products.flatMap(({ ingredient, row }) => {
    const ing = ingredients.get(textKey(ingredient))
    return ing ? [{ household_id: H, ingredient_id: ing.id, product_id: row.id, piece_grams: null, updated_at: at(today) }] : []
  })

  // Próxima compra a medias y una compra anterior terminada.
  const activeList = uuid()
  const pastList = uuid()
  const product = (ingredient: string) => products.find((p) => p.ingredient === ingredient)!
  const productItem = (ingredient: string, status: string, listId = activeList) => {
    const p = product(ingredient)
    return { id: uuid(), household_id: H, list_id: listId, product_id: p.row.id, context: CONTEXT, name: p.row.name, section: PRODUCT_SECTION[ingredient] ?? 'Otros', name_key: textKey(p.row.name), status, created_at: at(today), updated_at: at(today) }
  }
  const textItem = (name: string, section: Section, status: string, listId = activeList) => ({
    id: uuid(), household_id: H, list_id: listId, product_id: null, context: null, name, section, name_key: textKey(name), status, created_at: at(today), updated_at: at(today),
  })
  const pastDate = addDays(thisWeek, -10)
  const purchaseItems = [
    productItem('Pechuga de pollo', 'pending'),
    productItem('Salmón fresco', 'pending'),
    productItem('Tomate cherry', 'cart'),
    productItem('Aguacate', 'pending'),
    productItem('Huevos', 'bought'),
    productItem('Garbanzo cocido', 'pending'),
    productItem('Tomate triturado', 'cart'),
    productItem('Edamame', 'pending'),
    textItem('Pan de molde integral', 'Despensa', 'pending'),
    textItem('Papel de cocina', 'Otros', 'pending'),
    productItem('Macarrones', 'bought', pastList),
    productItem('Patatas', 'bought', pastList),
    productItem('Queso feta', 'bought', pastList),
    textItem('Detergente', 'Otros', 'bought', pastList),
  ]
  const favorites = ['Huevos', 'Tomate cherry', 'Aguacate', 'Macarrones'].map((ingredient) => {
    const p = product(ingredient)
    return { id: uuid(), household_id: H, product_id: p.row.id, context: CONTEXT, name: p.row.name, section: PRODUCT_SECTION[ingredient], created_at: at(today) }
  })

  return {
    households: [{ id: H, name: 'Demo' }],
    household_members: [{ household_id: H, user_id: DEMO_USER }],
    dishes: dishes.map((d) => ({ ...d, household_id: H })),
    ingredients: [...ingredients.values()],
    dish_ingredients: dishIngredients,
    rules: rules.map((r) => ({ ...r, household_id: H })),
    default_slots: defaults.map((d) => ({ ...d, household_id: H })),
    weekly_menus: weeklyMenus,
    menu_slots: menuSlots,
    catalog_products: products.map((p) => p.row),
    catalog_imports: [{ id: uuid(), context: CONTEXT, status: 'valida', source_date: priceDate, warehouse: null, product_count: products.length, finished_at: at(priceDate) }],
    household_products: householdProducts,
    purchase_lists: [
      { id: activeList, household_id: H, status: 'active', completed_at: null, created_at: at(pastDate) },
      { id: pastList, household_id: H, status: 'completed', completed_at: at(pastDate), created_at: at(addDays(pastDate, -20)) },
    ],
    purchase_list_items: purchaseItems,
    purchase_favorites: favorites,
    ai_preferences: [{ household_id: H, dislikes: [], allergies: [], cooking_for_two: true, tupper: false, air_fryer: true, notes: null }],
  }
}
