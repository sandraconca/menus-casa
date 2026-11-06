// Diagnóstico temporal de despliegue. No devuelve secretos.
export default async function handler(_req: any, res: any) {
  const checks: Record<string, string> = {}
  const imports: Array<[string, () => Promise<unknown>]> = [
    ['crypto', () => import('node:crypto')],
    ['supabase', () => import('@supabase/supabase-js')],
    ['client', () => import('../scripts/mercadona/client.mjs')],
    ['write', () => import('../scripts/mercadona/write-cart.mjs')],
    ['list', () => import('../src/shopping/list')],
    ['proposal', () => import('../src/shopping/mercadona-proposal')],
    ['server', () => import('./_lib/mercadona-server')],
    ['http', () => import('./_lib/http')],
  ]
  for (const [name, load] of imports) {
    try {
      await load()
      checks[name] = 'ok'
    } catch (error) {
      checks[name] = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    }
  }
  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(checks))
}
