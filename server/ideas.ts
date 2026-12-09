// POST /api/ideas («Ideas con IA»): comprueba la sesión y el hogar, lee vuestros platos y gustos con RLS,
// descuenta una petición del cupo diario y pide las ideas a DeepSeek. La clave de DeepSeek vive solo
// en Vercel (DEEPSEEK_API_KEY); al móvil solo vuelven las ideas ya comprobadas.
import { createClient } from '@supabase/supabase-js'
import {
  BadIdeasError,
  DEFAULT_PREFERENCES,
  buildMessages,
  parseIdeas,
  sanitizeRequest,
  type AiPreferences,
  type DishSummary,
} from '../src/ai/ideas'
import { nodeHandler } from './_lib/http'

export const DAILY_LIMIT = 20
/** Vercel corta la función a los 60 s (vercel.json); DeepSeek debe contestar antes. */
const CALL_TIMEOUT_MS = 50_000
const RETRY_IF_BEFORE_MS = 22_000

const env = (name: string) => process.env[name]?.trim() || undefined
const SUPABASE_URL = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
const SUPABASE_ANON = env('SUPABASE_ANON_KEY') ?? env('VITE_SUPABASE_ANON_KEY')
const SUPABASE_SERVICE =
  env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SUPABASE_SERVICE_ROL_KEY') ?? env('SUPABASE_SERVICE_KEY') ?? env('SUPABASE_SERVICE_ROLE')

class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const noSession = { persistSession: false, autoRefreshToken: false }

async function requireHousehold(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!SUPABASE_URL || !SUPABASE_ANON || !SUPABASE_SERVICE) {
    throw new HttpError(500, 'SERVER_CONFIG', 'Falta la configuración de Supabase en el servidor.')
  }
  if (!token) throw new HttpError(401, 'AUTH_REQUIRED', 'Inicia sesión en Gordi\'s.')
  const db = createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: noSession,
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'AUTH_INVALID', 'La sesión de Gordi\'s no es válida.')
  const { data: members, error: memberError } = await db.from('household_members').select('household_id').eq('user_id', data.user.id)
  if (memberError || members?.length !== 1) throw new HttpError(403, 'NO_HOUSEHOLD', 'No se pudo verificar el hogar.')
  return { db, householdId: members[0].household_id as string }
}

type DeepSeekResult = { content: string; finish: string | null }

async function askDeepSeek(system: string, user: string, signal: AbortSignal): Promise<DeepSeekResult> {
  const key = env('DEEPSEEK_API_KEY')
  if (!key) throw new HttpError(500, 'SERVER_CONFIG', 'Falta DEEPSEEK_API_KEY en el servidor.')
  const base = env('DEEPSEEK_BASE_URL') ?? 'https://api.deepseek.com'
  let response: Response
  try {
    response = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: env('DEEPSEEK_MODEL') ?? 'deepseek-flash',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        // Sin razonamiento: más rápido y más barato para devolver un json.
        thinking: { type: 'disabled' },
        response_format: { type: 'json_object' },
        max_tokens: 6000,
        stream: false,
      }),
    })
  } catch (error) {
    if (signal.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'La IA ha tardado demasiado.')
    console.error('ideas: DeepSeek no responde', error instanceof Error ? error.message : error)
    throw new HttpError(502, 'AI_UNREACHABLE', 'No se ha podido contactar con la IA.')
  }
  if (response.status === 402) throw new HttpError(402, 'NO_BALANCE', 'No queda saldo en DeepSeek.')
  if (response.status === 401 || response.status === 403) {
    throw new HttpError(500, 'SERVER_CONFIG', 'La clave de DeepSeek no es válida.')
  }
  if (!response.ok) {
    console.error('ideas: DeepSeek responde', response.status)
    throw new HttpError(503, 'AI_BUSY', 'La IA está saturada. Prueba en un momento.')
  }
  const payload = (await response.json().catch(() => null)) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  } | null
  if (payload?.usage) console.log('ideas: tokens', payload.usage.prompt_tokens, payload.usage.completion_tokens)
  const choice = payload?.choices?.[0]
  return { content: choice?.message?.content ?? '', finish: choice?.finish_reason ?? null }
}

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

    const admin = createClient(SUPABASE_URL!, SUPABASE_SERVICE!, { auth: noSession })
    const { data: allowed, error: quotaError } = await admin.rpc('ai_take_quota', { p_household: householdId, p_limit: DAILY_LIMIT })
    if (quotaError) throw new HttpError(500, 'DB', 'No se ha podido comprobar el límite de hoy.')
    if (!allowed) throw new HttpError(429, 'DAILY_LIMIT', `Habéis llegado a las ${DAILY_LIMIT} peticiones de hoy.`)

    const { system, user } = buildMessages(req, dishes, prefs)
    const names = all.map((d) => d.name)
    const started = Date.now()
    const signal = AbortSignal.timeout(CALL_TIMEOUT_MS)
    // Si la respuesta llega vacía o no se puede leer, se pide una vez más si queda tiempo.
    for (let attempt = 0; ; attempt++) {
      const { content, finish } = await askDeepSeek(system, user, signal)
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
    if (error instanceof HttpError) return json({ error: error.code, message: error.message }, error.status)
    console.error('ideas: error', error instanceof Error ? error.message : error)
    return json({ error: 'SERVER_ERROR', message: 'No se ha podido completar la petición.' }, 500)
  }
}

export default nodeHandler(handle)
