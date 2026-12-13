// «Importar receta»: de un enlace (TikTok o una web de recetas) o de un texto pegado a una propuesta de
// plato revisable. Funciones puras, sin red: el servidor (server/import.ts) descarga y llama a la IA.
import { BadIdeasError, FIELD_RULES, IDEA_EXAMPLE, parseIdeas, type AiPreferences, type Idea } from './ideas'

export const IMPORT_LIMITS = { text: 8000, url: 600, transcript: 6000, page: 12000 } as const

// ── Qué ha pegado ──────────────────────────────────────────────────────────────

export type ImportInput = { kind: 'url'; url: URL } | { kind: 'text'; text: string }

export class BadInputError extends Error {}

/** Enlace (el primero que aparezca) o texto. Los textos muy cortos no bastan para una receta. */
export function readInput(raw: unknown): ImportInput {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) throw new BadInputError('Pega un enlace o el texto de la receta.')
  const link = value.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  // Un enlace con poco texto alrededor (lo que comparte TikTok) es un enlace; un texto largo con un
  // enlace dentro (una receta copiada) es texto.
  if (link && value.length - link.length < 200) {
    if (link.length > IMPORT_LIMITS.url) throw new BadInputError('El enlace es demasiado largo.')
    let url: URL
    try {
      url = new URL(link)
    } catch {
      throw new BadInputError('El enlace no es válido.')
    }
    if (!isPublicHost(url.hostname)) throw new BadInputError('Ese enlace no se puede abrir.')
    return { kind: 'url', url }
  }
  if (value.length < 40) throw new BadInputError('Pega un enlace o un texto con la receta (ingredientes y pasos).')
  return { kind: 'text', text: value.slice(0, IMPORT_LIMITS.text) }
}

/** Solo webs públicas: nada de localhost, IPs privadas ni direcciones internas. */
export function isPublicHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return false
  if (h.includes(':')) return false // IPv6 literal: no hace falta para webs de recetas.
  const ip = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    if (a === 10 || a === 127 || a === 0 || a >= 224) return false
    if (a === 169 && b === 254) return false
    if (a === 172 && b >= 16 && b <= 31) return false
    if (a === 192 && b === 168) return false
    if (a === 100 && b >= 64 && b <= 127) return false
  }
  return h.includes('.')
}

export const isTikTok = (url: URL) => /(^|\.)tiktok\.com$/i.test(url.hostname)

/** Enlace limpio para guardar en las notas del plato (sin parámetros de seguimiento). */
export function cleanSourceUrl(url: URL): string {
  return `${url.protocol}//${url.hostname.replace(/^www\./, '')}${url.pathname}`.replace(/\/$/, '').slice(0, 200)
}

// ── TikTok ─────────────────────────────────────────────────────────────────────

export type TikTokSubtitle = { lang: string; source: string; url: string }
export type TikTokPost = {
  author: string | null
  title: string | null
  description: string
  isCarousel: boolean
  subtitles: TikTokSubtitle[]
}

/**
 * ¿Trae el texto algo de receta? (cantidades o una lista de ingredientes). Sirve para no gastar una
 * petición en un carrusel cuya receta solo está en las fotos.
 */
export function looksLikeRecipe(text: string): boolean {
  const t = text.replace(/#\S+/g, ' ')
  const amounts = t.match(/\d+(?:[.,]\d+)?\s*(?:g|gr|kg|ml|l|cl|ud|uds|cucharad\w*|cuchar\w*|tazas?|cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|cloves?|dientes?|huevos?|yemas?)\b/gi) ?? []
  return amounts.length >= 2 || /ingredientes|ingredients/i.test(t)
}

/** Los carruseles de fotos se leen con la dirección de vídeo (/photo/ no trae los datos). */
export function tiktokPageUrl(url: URL): URL {
  const u = new URL(url.toString())
  u.search = ''
  u.hash = ''
  u.pathname = u.pathname.replace(/\/photo\/(\d+)/, '/video/$1')
  return u
}

/** Datos del post en la página pública de TikTok; null si la página no los trae. */
export function parseTikTokHtml(html: string): TikTokPost | null {
  const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) return null
  let data: unknown
  try {
    data = JSON.parse(m[1])
  } catch {
    return null
  }
  const scope = (data as { __DEFAULT_SCOPE__?: Record<string, unknown> })?.__DEFAULT_SCOPE__
  const detail = scope?.['webapp.video-detail'] as { itemInfo?: { itemStruct?: Record<string, unknown> } } | undefined
  const item = detail?.itemInfo?.itemStruct
  if (!item) return null
  const video = (item.video ?? {}) as { subtitleInfos?: Record<string, unknown>[] }
  const imagePost = item.imagePost as { title?: unknown; images?: unknown[] } | undefined
  const author = (item.author as { uniqueId?: unknown } | undefined)?.uniqueId
  const subtitles = (video.subtitleInfos ?? [])
    .map((s) => ({ lang: String(s.LanguageCodeName ?? ''), source: String(s.Source ?? ''), url: String(s.Url ?? '') }))
    .filter((s) => /^https:\/\//.test(s.url))
  return {
    author: typeof author === 'string' ? author : null,
    title: typeof imagePost?.title === 'string' && imagePost.title.trim() ? imagePost.title.trim() : null,
    description: typeof item.desc === 'string' ? item.desc.trim() : '',
    isCarousel: Array.isArray(imagePost?.images) && imagePost.images.length > 0,
    subtitles,
  }
}

/**
 * Subtítulos que mejor cuentan lo que se dice: los automáticos del idioma original (ASR); si no hay,
 * la traducción al español; si no, cualquiera.
 */
export function pickSubtitle(list: TikTokSubtitle[]): TikTokSubtitle | null {
  return (
    list.find((s) => s.source === 'ASR') ??
    list.find((s) => s.lang.toLowerCase().startsWith('spa') || s.lang.toLowerCase().startsWith('es')) ??
    list[0] ??
    null
  )
}

/** Texto de unos subtítulos WebVTT, sin tiempos ni líneas repetidas. */
export function vttToText(vtt: string): string {
  const out: string[] = []
  for (const raw of vtt.split(/\r?\n/)) {
    const line = raw.replace(/<[^>]+>/g, '').trim()
    if (!line || line === 'WEBVTT' || /-->/.test(line) || /^\d+$/.test(line) || /^(NOTE|STYLE|Kind:|Language:)/.test(line)) continue
    if (out[out.length - 1] !== line) out.push(line)
  }
  return out.join(' ').replace(/\s+/g, ' ').trim().slice(0, IMPORT_LIMITS.transcript)
}

// ── Webs de recetas ────────────────────────────────────────────────────────────

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))

const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

function isRecipe(node: Record<string, unknown>) {
  const t = node['@type']
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))
}

function findRecipe(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n)
      if (r) return r
    }
    return null
  }
  const obj = node as Record<string, unknown>
  if (isRecipe(obj)) return obj
  return findRecipe(obj['@graph']) ?? findRecipe(obj.mainEntity)
}

function instructionLines(node: unknown): string[] {
  if (typeof node === 'string') return [stripTags(node)].filter(Boolean)
  if (Array.isArray(node)) return node.flatMap(instructionLines)
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    if (o.itemListElement) return [...(o.name ? [`${stripTags(String(o.name))}:`] : []), ...instructionLines(o.itemListElement)]
    if (typeof o.text === 'string') return [stripTags(o.text)]
    if (typeof o.name === 'string') return [stripTags(o.name)]
  }
  return []
}

/** Receta en formato estándar (schema.org/Recipe en JSON-LD) como texto; null si la web no la trae. */
export function jsonLdRecipeText(html: string): string | null {
  const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)
  for (const [, body] of scripts) {
    let data: unknown
    try {
      data = JSON.parse(body.trim())
    } catch {
      continue
    }
    const r = findRecipe(data)
    if (!r) continue
    const lines: string[] = []
    if (r.name) lines.push(`Título: ${stripTags(String(r.name))}`)
    if (r.recipeYield) lines.push(`Raciones: ${[r.recipeYield].flat().map(String).join(' / ')}`)
    if (r.totalTime || r.cookTime) lines.push(`Tiempo: ${String(r.totalTime ?? r.cookTime)}`)
    if (r.description) lines.push(`Descripción: ${stripTags(String(r.description)).slice(0, 500)}`)
    const ingredients = [r.recipeIngredient ?? r.ingredients].flat().filter((i): i is string => typeof i === 'string')
    if (ingredients.length) lines.push('Ingredientes:', ...ingredients.map((i) => `- ${stripTags(i)}`))
    const steps = instructionLines(r.recipeInstructions)
    if (steps.length) lines.push('Pasos:', ...steps.map((s, i) => `${i + 1}. ${s}`))
    if (ingredients.length) return lines.join('\n').slice(0, IMPORT_LIMITS.page)
  }
  return null
}

/** Título y texto visible de una página (para webs sin receta estándar). */
export function pageText(html: string): { title: string | null; text: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const body = html
    .replace(/<(head|title|script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h\d|br|tr)>/gi, '\n')
  const text = stripTags(body.replace(/\n/g, ' ¶ '))
    .split('¶')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
  return { title: title ? stripTags(title) : null, text: text.slice(0, IMPORT_LIMITS.page) }
}

// ── Mensajes para la IA ────────────────────────────────────────────────────────

export type ImportSource = {
  /** De dónde viene, para la IA y para las notas: «TikTok de @x», «web elcomidista.com», «texto pegado». */
  origin: string
  title?: string | null
  description?: string | null
  transcript?: string | null
  page?: string | null
}

export function buildImportMessages(source: ImportSource, prefs: AiPreferences) {
  const system = [
    'Eres el asistente de cocina de una pareja en España. Te paso el contenido de una receta (de un vídeo de TikTok, una web o un texto) y la conviertes en un plato para su recetario.',
    'Extrae SOLO la receta que aparece: no inventes un plato distinto. Si faltan cantidades o pasos, complétalos con criterio de cocina casera y dilo en "why".',
    'Todo en español de España: traduce si viene en otro idioma. Convierte tazas, onzas, libras y cucharadas a g o ml, y ajusta las cantidades a 2 raciones.',
    'Usa ingredientes como se llaman en un supermercado español, sin marcas.',
    'Si el contenido no tiene ninguna receta (ni ingredientes ni pasos reconocibles), responde {"ideas": []}. Un título o el nombre de un plato sin ingredientes no es una receta: no la inventes.',
    'Responde SOLO con un objeto json con la clave "ideas" y UNA sola receta, con este formato exacto:',
    JSON.stringify({ ideas: [{ ...IDEA_EXAMPLE, role: "plato" }] }),
    ...FIELD_RULES,
    '- Para esta receta, "why" es una frase corta (máximo 14 palabras) que resuma el plato o diga qué has tenido que completar.',
    '- steps: los pasos de la receta, de 3 a 10, cortos y en imperativo.',
    '- role: "postre" si es un dulce o un postre (galletas, bizcochos, tartas, flanes, helados, magdalenas, brownies, natillas…); si no, "plato". Un postre no entra en el menú semanal: rellena igualmente los demás campos (protein "ninguna" o la que tenga, carb "ninguno" si no aplica).',
  ].join('\n')

  const lines = [`Origen: ${source.origin}.`]
  if (source.title) lines.push(`Título: ${source.title}`)
  if (source.description) lines.push('', 'Descripción:', source.description)
  if (source.transcript) lines.push('', 'Lo que se dice en el vídeo (subtítulos automáticos, puede tener errores):', source.transcript)
  if (source.page) lines.push('', 'Contenido:', source.page)
  const p: string[] = []
  if (prefs.allergies.length) p.push(`Alergias e intolerancias: ${prefs.allergies.join(', ')}. No las quites de la receta, pero menciónalo en "why" si aparecen.`)
  if (prefs.air_fryer) p.push('Tienen freidora de aire.')
  if (p.length) lines.push('', ...p)
  lines.push('', 'Devuelve el json con la receta.')
  return { system, user: lines.join('\n') }
}

export class NoRecipeError extends Error {}

/** La receta de la respuesta. NoRecipeError si la IA dice que no hay receta; BadIdeasError si no se lee. */
export function parseImported(content: string): Idea {
  let data: unknown
  try {
    data = JSON.parse(content)
  } catch {
    throw new BadIdeasError('La respuesta no es JSON')
  }
  const raw = (data as { ideas?: unknown } | null)?.ideas
  if (Array.isArray(raw) && raw.length === 0) throw new NoRecipeError('No hay receta')
  // Sin comparar con vuestros platos: si el nombre ya existe, se avisa al guardar.
  return parseIdeas(content, []).ideas[0]
}
