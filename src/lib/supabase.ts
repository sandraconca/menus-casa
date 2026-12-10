import { createClient } from '@supabase/supabase-js'
import { demoFetch } from '../demo/db'
import { IS_DEMO } from '../demo/flag'

// En la demo no se leen: así el paquete de la demo no lleva la URL ni la clave del proyecto real.
const url = IS_DEMO ? undefined : (import.meta.env.VITE_SUPABASE_URL as string | undefined)
const anonKey = IS_DEMO ? undefined : (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)

/** false si faltan las variables de .env.local (o de Vercel): la app muestra un aviso. */
export const supabaseConfigured = IS_DEMO || Boolean(url && anonKey)

export const supabase = IS_DEMO
  ? demoClient()
  : createClient(url ?? 'http://localhost', anonKey ?? 'missing', {
      auth: { persistSession: true, autoRefreshToken: true },
    })

/** Demo (docs/demo.md): las peticiones las responde src/demo/db.ts y no hay tiempo real entre móviles. */
function demoClient() {
  const client = createClient('https://demo.invalid', 'demo', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: demoFetch },
  })
  const channel = { on: () => channel, subscribe: () => channel }
  Object.assign(client, {
    channel: () => channel,
    removeChannel: async () => 'ok',
  })
  return client
}
