// POST /api/ideas («Ideas con IA»): comprueba la sesión y el hogar, lee vuestros platos y gustos con RLS,
// descuenta una petición del cupo diario y pide las ideas a DeepSeek. La clave de DeepSeek vive solo
// en Vercel (DEEPSEEK_API_KEY); al móvil solo vuelven las ideas ya comprobadas.
import {
  BadIdeasError,
  DEFAULT_PREFERENCES,
  buildMessages,
  parseIdeas,
  sanitizeRequest,
  type AiPreferences,
  type DishSummary,
} from '../src/ai/ideas'
import { HttpError, askDeepSeek, errorResponse, json, requireHousehold, takeQuota } from './_lib/ai'
import { nodeHandler } from './_lib/http'

export { DAILY_LIMIT } from './_lib/ai'
/** Vercel corta la función a los 60 s (vercel.json); DeepSeek debe contestar antes. */
const CALL_TIMEOUT_MS = 50_000
const RETRY_IF_BEFORE_MS = 22_000

export async function handle(request: Request): Promise<Response> {
  try {
    if (request.method !== 'POST') return json({ error: 'METHOD' }, 405)
    const { db, householdId } = await requireHousehold(request)
    const req = sanitizeRequest(await request.json().catch(() => null))

    const [dishesRes, prefsRes] = await Promise.all([
      db.from('dishes').select('id, name, slot_fit, carb, protein, veg_level, heaviness, effort, preference, active, role').eq('household_id', householdId),
      db.from('ai_preferences').select('dislikes, allergies, cooking_for_two, tupper, air_fryer, notes').eq('household_id', householdId).maybeSingle(),
    ])
    if (dishesRes.error) throw new HttpError(500, 'DB', 'No se han podido leer vuestros platos.')
    if (prefsRes.error) throw new HttpError(500, 'DB', 'No se han podido leer vuestros gustos (¿falta la migración 0019?).')
    const all = dishesRes.data as (DishSummary & { active: boolean; role: string })[]
    const dishes = all.filter((d) => d.active && d.role === 'plato')
    const prefs: AiPreferences = { ...DEFAULT_PREFERENCES, ...(prefsRes.data ?? {}) }

    await takeQuota(householdId)

    const { system, user } = buildMessages(req, dishes, prefs)
    const names = all.map((d) => d.name)
    const started = Date.now()
    const signal = AbortSignal.timeout(CALL_TIMEOUT_MS)
    // Si la respuesta llega vacía o no se puede leer, se pide una vez más si queda tiempo.
    for (let attempt = 0; ; attempt++) {
      const { content, finish } = await askDeepSeek('ideas', system, user, signal)
      try {
        if (finish === 'length') throw new BadIdeasError('Respuesta cortada')
        return json(parseIdeas(content, names))
      } catch (error) {
        if (!(error instanceof BadIdeasError)) throw error
        console.error('ideas: respuesta no válida', error.message)
        if (attempt > 0 || Date.now() - started > RETRY_IF_BEFORE_MS) {
          throw new HttpError(502, 'BAD_OUTPUT', 'No se han podido leer las ideas.')
        }
      }
    }
  } catch (error) {
    return errorResponse('ideas', error)
  }
}

export default nodeHandler(handle)
