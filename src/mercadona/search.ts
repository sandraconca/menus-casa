// Búsqueda determinista en el catálogo (paso C2, mejora de búsqueda). Funciones PURAS, con tests.
//
// Tres conceptos separados:
//   - nombre del ingrediente (lo que sale en la receta),
//   - términos/alias de búsqueda (campo ingredients.aliases y sinónimos controlados),
//   - producto comercial elegido (no se elige solo; lo guarda el hogar).
//
// No hay IA ni servicios externos: normaliza, quita palabras vacías, singulariza con reglas cortas,
// amplía con sinónimos conocidos y ordena por alimento, sección, estado y formato. Una coincidencia
// literal del nombre no gana a una incompatibilidad clara (congelado cuando se pide fresco, plato
// preparado cuando se pide carne cruda, etc.).
import type { CatalogProduct } from './adapter'

export type Feature =
  | 'fresco'
  | 'congelado'
  | 'integral'
  | 'seco'
  | 'cocido'
  | 'triturado'
  | 'loncha'
  | 'rallado'
  | 'taquito'
  | 'asado'
  | 'ahumado'
  | 'preparado'
  | 'crudo'
  | 'troceado'
  | 'blanco'
  | 'marinado'
  | 'frito'
  | 'caramelizado'
  | 'polvo'
  | 'baby'
  | 'concentrado'
  | 'tira'

export type SearchQuery = {
  /** Palabras del nombre, ya normalizadas y en singular. */
  tokens: string[]
  /** Las que tienen que aparecer para considerar la coincidencia adecuada. */
  required: string[]
  /** Características que pueden estar en el nombre, la categoría o el formato. */
  features: Feature[]
  /** Términos que se consultan en el catálogo (incluye alias y sinónimos). */
  terms: string[]
  /** El nombre normalizado sin palabras vacías, para la coincidencia de frase. */
  phrase: string
  section: string | null
}

export type SearchHit<T extends CatalogProduct = CatalogProduct> = { product: T; fit: 'adequate' | 'review'; score: number; reasons: string[] }
export type SearchResults<T extends CatalogProduct = CatalogProduct> = { adequate: SearchHit<T>[]; alternatives: SearchHit<T>[]; terms: string[]; broadened: boolean }

const STOPWORDS = new Set([
  'de', 'del', 'en', 'con', 'para', 'al', 'a', 'y', 'o', 'u', 'la', 'el', 'los', 'las', 'un', 'una',
  'unos', 'unas', 'por', 'que', 'su', 'sus', 'mi', 'mis', 'lo', 'se', 'es', 'son', 'como',
])

/** Marcas que no deben impedir encontrar el alimento: si faltan, se avisa. */
const OPTIONAL = new Set(['ligeresa', 'hacendado', 'hellmann'])

/** Envases: son formato, no parte del nombre que deba cumplirse. */
const FORMAT = new Set(['bandeja', 'brick', 'lata', 'paquete', 'malla', 'tarrina', 'bote', 'botella', 'caja', 'bolsa', 'pieza'])

const IRREGULAR: Record<string, string> = {
  nueces: 'nuez', voces: 'voz', luces: 'luz', peces: 'pez', veces: 'vez', raices: 'raiz',
}

/** Minúsculas, sin tildes, solo letras/números y un espacio. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Singular conservador: no recorta a tres letras ni convierte «alas» en «al».
 * 「macarrones」→「macarron」, 「filetes」→「filete」, 「nueces」→「nuez」, 「alitas」→「alita」.
 */
export function singularize(word: string): string {
  if (word.length < 4) return word
  if (IRREGULAR[word]) return IRREGULAR[word]
  if (word.endsWith('es')) {
    const stem = word.slice(0, -2)
    // Consonante final típica de singular: macarrón, limón, papel, pared, mes…
    if (/[rnldzjsx]$/.test(stem)) return stem
    // Tomate(s), filete(s), aguacate(s)…
    return word.slice(0, -1)
  }
  return word.endsWith('s') ? word.slice(0, -1) : word
}

export function tokenize(text: string): string[] {
  return normalize(text).split(' ').filter(Boolean).map(singularize)
}

const FEATURE_WORDS: Record<string, Feature> = {
  fresco: 'fresco',
  fresca: 'fresco',
  congelado: 'congelado',
  congelada: 'congelado',
  ultracongelado: 'congelado',
  ultracongelada: 'congelado',
  integral: 'integral',
  seco: 'seco',
  seca: 'seco',
  cocido: 'cocido',
  cocida: 'cocido',
  triturado: 'triturado',
  triturada: 'triturado',
  loncha: 'loncha',
  loncheado: 'loncha',
  loncheada: 'loncha',
  rallado: 'rallado',
  rallada: 'rallado',
  taquito: 'taquito',
  taco: 'taquito',
  asado: 'asado',
  asada: 'asado',
  ahumado: 'ahumado',
  ahumada: 'ahumado',
  preparado: 'preparado',
  preparada: 'preparado',
  crudo: 'crudo',
  cruda: 'crudo',
  troceado: 'troceado',
  troceada: 'troceado',
  trozo: 'troceado',
  cortado: 'troceado',
  cortada: 'troceado',
  dado: 'troceado',
  laminado: 'troceado',
  laminada: 'troceado',
  blanco: 'blanco',
  blanca: 'blanco',
  marinado: 'marinado',
  marinada: 'marinado',
  adobado: 'marinado',
  adobada: 'marinado',
  frito: 'frito',
  frita: 'frito',
  caramelizado: 'caramelizado',
  caramelizada: 'caramelizado',
  polvo: 'polvo',
  baby: 'baby',
  concentrado: 'concentrado',
  concentrada: 'concentrado',
  tira: 'tira',
  cinta: 'tira',
}

/** Sinónimos controlados. No fusionan ingredientes: solo amplían cómo se busca lo mismo. */
const SYNONYMS: Record<string, string[]> = {
  ternera: ['vacuno', 'vacuna'],
  vacuno: ['ternera', 'vacuna'],
  alita: ['ala'],
  ala: ['alita'],
  espagueti: ['spaghetti'],
  spaghetti: ['espagueti'],
  liquida: ['ligera'],
  ligera: ['liquida'],
  cocido: ['puchero'],
  puchero: ['cocido'],
  arreglo: ['preparado'],
  preparado: ['arreglo'],
}

const unique = <T,>(values: T[]): T[] => [...new Set(values)]

const keep = (t: string) => (t.length >= 2 || /^\d+$/.test(t)) && !STOPWORDS.has(t)

export function parseSearch(term: string, aliases: string[] = [], section: string | null = null): SearchQuery {
  const tokens = unique(tokenize(term).filter(keep))
  const aliasTokens = unique(aliases.flatMap((a) => tokenize(a)).filter(keep))
  const features = unique(tokens.map((t) => FEATURE_WORDS[t]).filter((f): f is Feature => Boolean(f)))
  // Cabezas genéricas: «queso mozzarella» se encuentra con «Mozzarella»; «pasta de tomate» con
  // «Tomate concentrado». Solo se quitan si queda otra palabra que identifique el alimento.
  const generic = new Set(['queso'])
  if (tokens.includes('tomate')) generic.add('pasta')
  const required = unique(
    tokens.filter((t) => (!FEATURE_WORDS[t] || t === 'cocido') && !OPTIONAL.has(t) && !FORMAT.has(t) && !generic.has(t)),
  )
  const terms = unique([...tokens, ...aliasTokens, ...tokens.flatMap((t) => SYNONYMS[t] ?? []), ...aliasTokens.flatMap((t) => SYNONYMS[t] ?? [])])
    .filter(keep)
  return { tokens, required, features, terms, phrase: tokens.join(' '), section }
}

const has = (tokens: Set<string>, token: string) => tokens.has(token)

function productTokens(p: CatalogProduct): Set<string> {
  return new Set([
    ...tokenize(p.name),
    ...tokenize(p.category ?? ''),
    ...tokenize(p.packaging ?? ''),
    ...tokenize(p.size_format ?? ''),
    ...tokenize(p.search ?? ''),
  ])
}

function featurePresent(p: CatalogProduct, feature: Feature): boolean {
  const tokens = productTokens(p)
  const nameTokens = new Set(tokenize(p.name))
  const category = normalize(p.category ?? '')
  switch (feature) {
    case 'fresco':
      if (['congelado', 'congelada', 'preparado', 'preparada', 'asado', 'asada', 'ahumado', 'ahumada', 'cocido', 'cocida', 'frito', 'frita', 'marinado', 'marinada', 'adobado', 'adobada'].some((f) => has(tokens, f))) return false
      return (
        has(tokens, 'fresco') ||
        has(tokens, 'fresca') ||
        category.startsWith('carne') ||
        category.startsWith('marisco y pescado') ||
        category.startsWith('fruta y verdura')
      )
    case 'congelado':
      return has(tokens, 'congelado') || has(tokens, 'congelada') || category.includes('congelado')
    case 'integral':
      return has(tokens, 'integral')
    case 'seco':
      // La legumbre que no dice «cocida» se vende seca; el tarro o el plato preparado sí lo dicen.
      return has(tokens, 'seco') || has(tokens, 'seca') || (category.includes('legumbre') && !has(tokens, 'cocido') && !has(tokens, 'cocida'))
    case 'cocido':
      return has(nameTokens, 'cocido') || has(nameTokens, 'cocida') || has(nameTokens, 'puchero')
    case 'triturado':
      return has(nameTokens, 'triturado') || has(nameTokens, 'triturada')
    case 'loncha':
      return has(nameTokens, 'loncha') || has(nameTokens, 'loncheado') || has(nameTokens, 'loncheada') || category.includes('lonchas')
    case 'rallado':
      // «Queso lonchas, rallado y en porciones» es una categoría: no todo lo que hay dentro es rallado.
      return has(nameTokens, 'rallado') || has(nameTokens, 'rallada')
    case 'taquito':
      return has(nameTokens, 'taquito') || has(nameTokens, 'taco')
    case 'asado':
      return has(nameTokens, 'asado') || has(nameTokens, 'asada')
    case 'ahumado':
      // «Salazones y ahumados» es una categoría: no todo lo que hay dentro está ahumado.
      return has(nameTokens, 'ahumado') || has(nameTokens, 'ahumada')
    case 'preparado':
      // «Pizzas y platos preparados» es una categoría, no una característica del producto: una masa
      // fresca de pizza no está preparada. Solo cuenta el nombre o el arreglo de carne.
      return ['preparado', 'preparada', 'arreglo'].some((f) => nameTokens.has(f)) || category.startsWith('carne arreglo')
    case 'crudo':
      return has(nameTokens, 'crudo') || has(nameTokens, 'cruda')
    case 'troceado':
      return ['troceado', 'troceada', 'trozo', 'cortado', 'cortada', 'dado', 'laminado', 'laminada'].some((f) => nameTokens.has(f))
    case 'blanco':
      return has(nameTokens, 'blanco') || has(nameTokens, 'blanca')
    case 'marinado':
      return has(nameTokens, 'marinado') || has(nameTokens, 'marinada') || has(nameTokens, 'adobado') || has(nameTokens, 'adobada')
    case 'frito':
      return has(nameTokens, 'frito') || has(nameTokens, 'frita')
    case 'caramelizado':
      return has(nameTokens, 'caramelizado') || has(nameTokens, 'caramelizada')
    case 'polvo':
      return has(nameTokens, 'polvo')
    case 'baby':
      return has(nameTokens, 'baby')
    case 'concentrado':
      return has(nameTokens, 'concentrado') || has(nameTokens, 'concentrada')
    case 'tira':
      return has(nameTokens, 'tira') || has(nameTokens, 'cinta')
    default:
      return false
  }
}

const FEATURE_REASON: Record<Feature, string> = {
  fresco: 'No consta que sea fresco',
  congelado: 'No consta que sea congelado',
  integral: 'No dice integral',
  seco: 'No dice seco',
  cocido: 'No dice cocido',
  triturado: 'No dice triturado',
  loncha: 'No dice lonchas',
  rallado: 'No dice rallado',
  taquito: 'No dice taquitos',
  asado: 'No dice asado',
  ahumado: 'No dice ahumado',
  preparado: 'No dice preparado',
  crudo: 'No dice crudo',
  troceado: 'No dice troceado',
  blanco: 'No dice blanco',
  marinado: 'No dice marinado',
  frito: 'No dice frito',
  caramelizado: 'No dice caramelizado',
  polvo: 'No dice en polvo',
  baby: 'No dice baby',
  concentrado: 'No dice concentrado',
  tira: 'No dice en tiras',
}

const UNEXPECTED: { feature: Feature; label: string; severe: boolean }[] = [
  { feature: 'congelado', label: 'Está congelado', severe: true },
  { feature: 'preparado', label: 'Está preparado', severe: true },
  { feature: 'asado', label: 'Está asado', severe: true },
  { feature: 'ahumado', label: 'Está ahumado', severe: true },
  { feature: 'marinado', label: 'Está adobado o marinado', severe: true },
  { feature: 'frito', label: 'Está frito', severe: true },
  { feature: 'cocido', label: 'Está cocido', severe: false },
  { feature: 'triturado', label: 'Está triturado', severe: false },
  { feature: 'rallado', label: 'Está rallado', severe: false },
  { feature: 'taquito', label: 'Está en taquitos', severe: false },
]

function tokenMatches(tokens: Set<string>, token: string): boolean {
  if (has(tokens, token)) return true
  return (SYNONYMS[token] ?? []).some((s) => has(tokens, s))
}

/** Suma puntos por sección y marco incompatibilidades de estado. */
function sectionScore(p: CatalogProduct, q: SearchQuery, reasons: string[]): { score: number; incompatible: boolean } {
  const category = normalize(p.category ?? '')
  const subcategory = normalize((p.category ?? '').split('›')[1] ?? '')
  let score = 0
  let incompatible = false
  const frozen = featurePresent(p, 'congelado')

  // Un plato preparado no es un ingrediente, aunque su categoría contenga «pizzas».
  if (subcategory.includes('platos preparados') || subcategory.includes('listo para comer')) {
    score -= 50
    incompatible = true
    reasons.push('Es un plato preparado, no un ingrediente')
  }

  switch (q.section) {
    case 'Carne y pescado':
      if (category.startsWith('carne') || category.startsWith('marisco y pescado')) score += 15
      else if (category.startsWith('congelados')) score += 0
      else if (category.startsWith('pizzas y platos preparados')) {
        score -= 50
        incompatible = true
        reasons.push('Es un plato preparado, no carne o pescado fresco')
      } else if (category.startsWith('charcuteria')) score -= 15
      else if (/^(fruta y verdura|arroz|conservas|panaderia|aceite|cereales|azucar)/.test(category)) {
        score -= 30
        reasons.push('No es carne ni pescado')
      }
      break
    case 'Congelados':
      if (frozen) score += 20
      else {
        score -= 30
        reasons.push('No es congelado')
      }
      break
    case 'Fruta y verdura':
      if (category.startsWith('fruta y verdura')) score += 15
      else if (category.startsWith('congelados')) score -= 15
      else if (category.startsWith('conservas')) score -= 20
      else {
        score -= 25
        reasons.push('No es fruta o verdura')
      }
      break
    case 'Refrigerados':
      if (category.startsWith('charcuteria y quesos') || category.startsWith('huevos leche')) score += 10
      else if (category.startsWith('congelados')) {
        score -= 20
        incompatible = true
        reasons.push('Es congelado, no refrigerado')
      } else if (
        category.startsWith('pizzas') ||
        category.startsWith('arroz legumbres y pasta') ||
        category.startsWith('panaderia')
      ) {
        // Masas frescas, pasta fresca y gnocchi se venden fuera del lineal de refrigerados.
        score += 0
      } else {
        score -= 20
        incompatible = true
        reasons.push('No es un producto refrigerado')
      }
      break
    case 'Despensa':
      if (/^(arroz|conservas|aceite|panaderia|cereales|azucar|bodega)/.test(category)) score += 8
      break
    default:
      break
  }

  // Crema, puré o sopa no son verdura fresca troceada, aunque el nombre contenga «calabaza».
  if (q.section === 'Fruta y verdura' && /^(crema|pure|sopa|gazpacho)\b/.test(normalize(p.name))) {
    incompatible = true
    reasons.push('Es una crema o puré, no verdura fresca')
  }
  if (q.features.includes('loncha') && (featurePresent(p, 'rallado') || featurePresent(p, 'taquito'))) {
    incompatible = true
    reasons.push('Es rallado o en taco, no lonchas')
  }
  if (q.required.includes('cocido') && q.features.includes('preparado') && category.startsWith('marisco y pescado')) {
    score -= 20
    reasons.push('Es pescado o marisco, no un preparado de carne para cocido')
  }
  return { score, incompatible }
}

function scoreProduct<T extends CatalogProduct>(p: T, q: SearchQuery): SearchHit<T> | null {
  const all = productTokens(p)
  const nameTokens = new Set(tokenize(p.name))
  const name = normalize(p.name)
  const reasons: string[] = []
  let score = 0
  let incompatible = false

  // Las palabras imprescindibles se buscan en el NOMBRE, no en la categoría: «Charcutería y quesos»
  // no convierte un chorizo en queso, ni «Arroz y pasta» convierte unos canelones en arroz.
  // Las cabezas genéricas («queso», «pasta de tomate») sí valen para que un queso de otra variedad
  // aparezca como alternativa que revisar, sin colar embutidos ni canelones.
  const generic = q.tokens.filter((t) => t === 'queso' || (t === 'pasta' && q.tokens.includes('tomate')))
  const contextTokens = [...q.required, ...generic]
  if (q.required.length > 0 && !contextTokens.some((t) => tokenMatches(nameTokens, t))) return null

  const missingRequired = q.required.filter((t) => !tokenMatches(nameTokens, t))
  if (missingRequired.length) reasons.push(`No aparece ${missingRequired.map((t) => `«${t}»`).join(' o ')}`)
  else score += 20

  for (const t of q.required) if (tokenMatches(all, t)) score += 12
  for (const t of q.tokens) if (tokenMatches(all, t)) score += 4
  if (q.phrase && name.includes(q.phrase)) score += 25
  if (q.phrase && name.startsWith(q.phrase)) score += 10

  const missingFeatures = q.features.filter((f) => !featurePresent(p, f))
  for (const f of q.features) {
    if (featurePresent(p, f)) score += 10
    else reasons.push(FEATURE_REASON[f])
  }

  const missingOptional = q.tokens.filter((t) => OPTIONAL.has(t) && !tokenMatches(all, t))
  if (missingOptional.length) reasons.push(`No dice ${missingOptional.map((t) => `«${t}»`).join(' o ')}`)

  for (const u of UNEXPECTED) {
    if (q.features.includes(u.feature) || !featurePresent(p, u.feature)) continue
    // En la sección Congelados lo congelado es lo esperado; una cebolla crujiente puede estar frita.
    if (u.feature === 'congelado' && q.section === 'Congelados') continue
    if (u.feature === 'frito' && q.tokens.includes('crujiente')) continue
    reasons.push(u.label)
    score -= 25
    if (u.severe) incompatible = true
  }

  const section = sectionScore(p, q, reasons)
  score += section.score
  incompatible ||= section.incompatible

  // Un filete no es hígado; una pizza preparada no es masa de pizza.
  if (q.required.includes('filete') && has(all, 'higado')) {
    incompatible = true
    reasons.push('Es hígado, no filete')
  }
  if (q.required.includes('masa') && !has(all, 'masa')) {
    incompatible = true
    reasons.push('Es una pizza preparada, no masa')
  }
  if (q.required.includes('nuez') && ['moscada', 'brasil', 'macadamia', 'pecana'].some((f) => has(nameTokens, f))) {
    incompatible = true
    reasons.push('Es otro fruto seco, no nueces')
  }

  // Elaboraciones que no son el corte o la verdura pedidos (burger, brocheta, pasta rellena…).
  const FORMS = [
    'burger', 'hamburguesa', 'albondiga', 'salchicha', 'croqueta', 'empanadilla', 'nugget', 'brocheta',
    'pizza', 'lasana', 'canelon', 'tortilla', 'rellena', 'relleno', 'aceituna', 'picada', 'bizcocho',
    'mermelada', 'helado', 'bebida', 'smoothie', 'trenza', 'bollo', 'magdalena', 'galleta', 'tarta',
  ]
  const form = FORMS.find((f) => has(nameTokens, f))
  if (form && !q.tokens.includes(form)) {
    score -= 50
    reasons.push(`Es una elaboración con ${form}, no el ingrediente`)
    if (!['pizza', 'lasana', 'canelon', 'tortilla'].includes(form)) incompatible = true
  }

  const fit: SearchHit['fit'] =
    !incompatible && missingRequired.length === 0 && missingFeatures.length === 0 && missingOptional.length === 0 && score >= 40
      ? 'adequate'
      : 'review'

  if (fit === 'review' && reasons.length === 0) reasons.push('Coincidencia parcial: comprobad el formato')
  return { product: p, fit, score, reasons: unique(reasons) }
}

/** Ordena candidatos y separa coincidencias adecuadas de alternativas que hay que revisar. */
export function rankProducts<T extends CatalogProduct>(products: T[], query: SearchQuery): SearchResults<T> {
  const byId = new Map(products.map((p) => [p.id, p]))
  const hits = [...byId.values()]
    .map((p) => scoreProduct(p, query))
    .filter((h): h is SearchHit<T> => Boolean(h))
    .sort((a, b) => {
      if (a.fit !== b.fit) return a.fit === 'adequate' ? -1 : 1
      if (b.score !== a.score) return b.score - a.score
      return a.product.name.localeCompare(b.product.name, 'es')
    })
  return {
    adequate: hits.filter((h) => h.fit === 'adequate').slice(0, 20),
    alternatives: hits.filter((h) => h.fit === 'review').slice(0, 20),
    terms: query.terms,
    broadened: false,
  }
}
