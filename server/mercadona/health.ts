// Diagnóstico de despliegue: solo booleanos de presencia, nunca valores.
import { createClient } from '@supabase/supabase-js'
import { json } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

function jwtInfo(token: string) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
      role?: string
      ref?: string
      iss?: string
    }
    return { role: payload.role ?? null, ref: payload.ref ?? null, iss: payload.iss ?? null }
  } catch {
    return null
  }
}

export default nodeHandler(async () => {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const service =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROL_KEY ??
    process.env.SUPABASE_SERVICE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE
  let serviceCheck: unknown = { checked: false }
  let serviceHttp: unknown = { checked: false }
  if (url && service) {
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await db.from('household_members').select('household_id', { head: true, count: 'exact' }).limit(1)
    serviceCheck = {
      checked: true,
      ok: !error,
      code: error?.code ?? null,
      message: error?.message?.slice(0, 120) ?? null,
    }
    try {
      const response = await fetch(`${url}/rest/v1/household_members?select=household_id&limit=1`, {
        headers: { apikey: service, Authorization: `Bearer ${service}` },
      })
      serviceHttp = {
        checked: true,
        status: response.status,
        body: (await response.text()).slice(0, 120),
      }
    } catch (error) {
      serviceHttp = { checked: true, error: error instanceof Error ? error.message : 'fetch' }
    }
  }
  return json({
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    vercelEnv: process.env.VERCEL_ENV ?? null,
    envNames: Object.keys(process.env)
      .filter((key) => /SUPABASE|MERCADONA/.test(key))
      .sort(),
    env: {
      supabaseUrl: Boolean((process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL)?.trim()),
      supabaseAnon: Boolean((process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY)?.trim()),
      serviceRole: Boolean(
        (
          process.env.SUPABASE_SERVICE_ROLE_KEY ??
          process.env.SUPABASE_SERVICE_ROL_KEY ??
          process.env.SUPABASE_SERVICE_KEY ??
          process.env.SUPABASE_SERVICE_ROLE
        )?.trim(),
      ),
      tokenKey: Boolean(process.env.MERCADONA_TOKEN_KEY?.trim()),
    },
    serviceJwt: service ? jwtInfo(service) : null,
    serviceCheck,
    serviceHttp,
  })
})
