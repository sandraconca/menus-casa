// POST /api/import («Importar receta»): recibe un enlace (TikTok o una web) o un texto pegado, lee la
// receta y se la pide ordenada a DeepSeek. Devuelve una propuesta para revisar; no guarda nada.
import { BadIdeasError, DEFAULT_PREFERENCES, type AiPreferences } from '../src/ai/ideas'
import {
  BadInputError,
  NoRecipeError,
  buildImportMessages,
  cleanSourceUrl,
  isPublicHost,
  isTikTok,
  looksLikeRecipe,
  jsonLdRecipeText,
  pageText,
  parseImported,
  parseTikTokHtml,
  pickSubtitle,
  readInput,
  tiktokPageUrl,
  vttToText,
  type ImportSource,
} from '../src/ai/importRecipe'
import { HttpError, askDeepSeek, errorResponse, json, requireHousehold, takeQuota } from './_lib/ai'
import { nodeHandler } from './_lib/http'

const FETCH_TIMEOUT_MS = 15_000
const AI_TIMEOUT_MS = 40_000
const MAX_PAGE_BYTES = 3_000_000
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
}

/** Descarga una página siguiendo redirecciones, pero solo hacia webs públicas. */
async function fetchPage(start: URL, signal: AbortSignal): Promise<{ url: URL; html: string }> {
  let url = start
  for (let hop = 0; hop < 5; hop++) {
    if (!isPublicHost(url.hostname) || !/^https?:$/.test(url.protocol)) {
      throw new HttpError(400, 'BAD_INPUT', 'Ese enlace no se puede abrir.')
    }
    let response: Response
    try {
      response = await fetch(url, { headers: BROWSER_HEADERS, redirect: 'manual', signal })
    } catch {
      throw new HttpError(502, 'UNREADABLE', 'No se ha podido abrir el enlace.')
    }
    const next = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && next) {
      url = new URL(next, url)
      continue
    }
    if (!response.ok) {
      console.log('import: la página responde', response.status, url.hostname)
      throw new HttpError(502, 'UNREADABLE', 'La página no se ha podido leer.')
    }
    const length = Number(response.headers.get('content-length') ?? 0)
    if (length > MAX_PAGE_BYTES) throw new HttpError(502, 'UNREADABLE', 'La página es demasiado grande.')
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > MAX_PAGE_BYTES) throw new HttpError(502, 'UNREADABLE', 'La página es demasiado grande.')
    return { url, html: new TextDecoder('utf-8').decode(buffer) }
  }
  throw new HttpError(502, 'UNREADABLE', 'El enlace redirige demasiadas veces.')
}

async function fromTikTok(start: URL, signal: AbortSignal): Promise<{ source: ImportSource; carousel: boolean; link: string }> {
  // Los enlaces cortos (vm.tiktok.com) llevan al post; después se lee siempre la dirección de vídeo.
  const short = !/\/(video|photo)\/\d+/.test(start.pathname)
  let url = start
  let html = ''
  if (short) ({ url, html } = await fetchPage(start, signal))
  const page = tiktokPageUrl(url)
  if (!short || page.toString() !== url.toString()) ({ html } = await fetchPage(page, signal))
  const post = parseTikTokHtml(html)
  if (!post) {
    console.log('import: TikTok sin datos', html.length)
    throw new HttpError(502, 'UNREADABLE', 'TikTok no ha dejado leer este post.')
  }
  let transcript: string | null = null
  const sub = pickSubtitle(post.subtitles)
  if (sub) {
    try {
      const r = await fetch(sub.url, { headers: { ...BROWSER_HEADERS, Referer: 'https://www.tiktok.com/' }, signal })
      if (r.ok) transcript = vttToText(await r.text()) || null
    } catch {
      // Sin subtítulos se sigue con la descripción.
    }
  }
  console.log('import: TikTok', { carousel: post.isCarousel, desc: post.description.length, transcript: transcript?.length ?? 0 })
  return {
    source: {
      origin: post.author ? `TikTok de @${post.author}` : 'TikTok',
      title: post.title,
      description: post.description,
      transcript,
    },
    carousel: post.isCarousel,
    link: cleanSourceUrl(page),
  }
}

async function fromWeb(start: URL, signal: AbortSignal): Promise<{ source: ImportSource; link: string }> {
  const { url, html } = await fetchPage(start, signal)
  const host = url.hostname.replace(/^www\./, '')
  const recipe = jsonLdRecipeText(html)
  if (recipe) return { source: { origin: `web ${host}`, page: recipe }, link: cleanSourceUrl(url) }
  const { title, text } = pageText(html)
  if (text.length < 80) throw new HttpError(502, 'UNREADABLE', 'La página no tiene texto que leer.')
  return { source: { origin: `web ${host}`, title, page: text }, link: cleanSourceUrl(url) }
}

export async function handle(request: Request): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { db, householdId } = await requireHousehold(request)
    const body = (await request.json().catch(() => null)) as { input?: unknown } | null
    let input
    try {
      input = readInput(body?.input)
    } catch (error) {
      if (error instanceof BadInputError) throw new HttpError(400, 'BAD_INPUT', error.message)
      throw error
    }

    const prefsRes = await db.from('ai_preferences').select('allergies, air_fryer').eq('household_id', householdId).maybeSingle()
    const prefs: AiPreferences = { ...DEFAULT_PREFERENCES, ...(prefsRes.data ?? {}) }

    // Primero se lee el enlace (gratis); el cupo de la IA solo se gasta si hay algo que leer.
    const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
    let source: ImportSource
    let carousel = false
    let link: string | null = null
    if (input.kind === 'text') {
      source = { origin: 'texto pegado', page: input.text }
    } else if (isTikTok(input.url)) {
      ;({ source, carousel, link } = await fromTikTok(input.url, signal))
    } else {
      ;({ source, link } = await fromWeb(input.url, signal))
    }

    if (carousel && !source.transcript && !looksLikeRecipe(source.description ?? '')) {
      throw new HttpError(422, 'CAROUSEL', 'La receta está en las fotos del carrusel y aún no sé leerlas.')
    }

    await takeQuota(householdId)
    const { system, user } = buildImportMessages(source, prefs)
    const aiSignal = AbortSignal.timeout(AI_TIMEOUT_MS)
    for (let attempt = 0; ; attempt++) {
      const { content, finish } = await askDeepSeek('import', system, user, aiSignal)
      try {
        if (finish === 'length') throw new BadIdeasError('Respuesta cortada')
        const recipe = { ...parseImported(content), source: link }
        return json({ recipe, carousel })
      } catch (error) {
        if (error instanceof NoRecipeError) {
          throw carousel
            ? new HttpError(422, 'CAROUSEL', 'La receta está en las fotos del carrusel y aún no sé leerlas.')
            : new HttpError(422, 'NO_RECIPE', 'No he encontrado ninguna receta ahí.')
        }
        if (!(error instanceof BadIdeasError)) throw error
        console.error('import: respuesta no válida', error.message)
        if (attempt > 0) throw new HttpError(502, 'BAD_OUTPUT', 'No se ha podido leer la receta.')
      }
    }
  } catch (error) {
    return errorResponse('import', error)
  }
}

export default nodeHandler(handle)
