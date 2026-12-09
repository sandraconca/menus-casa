// Piezas comunes de las funciones con IA (/api/ideas y /api/import): sesión y hogar, cupo diario y la
// llamada a DeepSeek. La clave de DeepSeek y la de servicio de Supabase viven solo en Vercel.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Peticiones a la IA por hogar y día (ideas, importaciones y recetas completadas, juntas). */
export const DAILY_LIMIT = 40

export const env = (name: string) => process.env[name]?.trim() || undefined
const SUPABASE_URL = () => env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
const SUPABASE_ANON = () => env('SUPABASE_ANON_KEY') ?? env('VITE_SUPABASE_ANON_KEY')
const SUPABASE_SERVICE = () =>
  env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SUPABASE_SERVICE_ROL_KEY') ?? env('SUPABASE_SERVICE_KEY') ?? env('SUPABASE_SERVICE_ROLE')

export class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

/** Respuesta de error: los HttpError tal cual; el resto, genérico (el detalle solo al registro). */
export function errorResponse(label: string, error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.code, message: error.message }, error.status)
  console.error(`${label}: error`, error instanceof Error ? error.message : error)
  return json({ error: 'SERVER_ERROR', message: 'No se ha podido completar la petición.' }, 500)
}

const noSession = { persistSession: false, autoRefreshToken: false }

/** Comprueba el token de Supabase y devuelve un cliente con RLS y el hogar (exactamente uno). */
export async function requireHousehold(request: Request): Promise<{ db: SupabaseClient; householdId: string }> {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const url = SUPABASE_URL()
  const anon = SUPABASE_ANON()
  if (!url || !anon || !SUPABASE_SERVICE()) {
    throw new HttpError(500, 'SERVER_CONFIG', 'Falta la configuración de Supabase en el servidor.')
  }
  if (!token) throw new HttpError(401, 'AUTH_REQUIRED', 'Inicia sesión en Gordi\'s.')
  const db = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: noSession,
  })
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'AUTH_INVALID', 'La sesión de Gordi\'s no es válida.')
  const { data: members, error: memberError } = await db.from('household_members').select('household_id').eq('user_id', data.user.id)
  if (memberError || members?.length !== 1) throw new HttpError(403, 'NO_HOUSEHOLD', 'No se pudo verificar el hogar.')
  return { db, householdId: members[0].household_id as string }
}

/** Descuenta una petición del cupo de hoy (ai_take_quota, 0019); 429 si ya no quedan. */
export async function takeQuota(householdId: string): Promise<void> {
  const admin = createClient(SUPABASE_URL()!, SUPABASE_SERVICE()!, { auth: noSession })
  const { data: allowed, error } = await admin.rpc('ai_take_quota', { p_household: householdId, p_limit: DAILY_LIMIT })
  if (error) throw new HttpError(500, 'DB', 'No se ha podido comprobar el límite de hoy.')
  if (!allowed) throw new HttpError(429, 'DAILY_LIMIT', `Habéis llegado a las ${DAILY_LIMIT} peticiones de hoy.`)
}

export type DeepSeekResult = { content: string; finish: string | null }

/** Una llamada a DeepSeek que devuelve json. `label` solo sirve para el registro de Vercel. */
export async function askDeepSeek(label: string, system: string, user: string, signal: AbortSignal): Promise<DeepSeekResult> {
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
    console.error(`${label}: DeepSeek no responde`, error instanceof Error ? error.message : error)
    throw new HttpError(502, 'AI_UNREACHABLE', 'No se ha podido contactar con la IA.')
  }
  if (response.status === 402) throw new HttpError(402, 'NO_BALANCE', 'No queda saldo en DeepSeek.')
  if (response.status === 401 || response.status === 403) {
    throw new HttpError(500, 'SERVER_CONFIG', 'La clave de DeepSeek no es válida.')
  }
  if (!response.ok) {
    console.error(`${label}: DeepSeek responde`, response.status)
    throw new HttpError(503, 'AI_BUSY', 'La IA está saturada. Prueba en un momento.')
  }
  const payload = (await response.json().catch(() => null)) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  } | null
  if (payload?.usage) console.log(`${label}: tokens`, payload.usage.prompt_tokens, payload.usage.completion_tokens)
  const choice = payload?.choices?.[0]
  return { content: choice?.message?.content ?? '', finish: choice?.finish_reason ?? null }
}
