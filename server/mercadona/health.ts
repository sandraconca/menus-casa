// Diagnóstico de despliegue: solo booleanos de presencia, nunca valores.
import { json } from '../_lib/mercadona-server'
import { nodeHandler } from '../_lib/http'

export default nodeHandler(async () =>
  json({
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
  }),
)
