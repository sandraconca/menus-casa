// Prueba del servidor «Completar con IA» ya empaquetado (api/complete.mjs, npm run build:server) con
// Supabase y DeepSeek simulados: no sale nada a internet.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

let handler
let state
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeFetch(url, init = {}) {
  const u = String(url)
  if (u.startsWith('https://ds.test/')) {
    state.deepseek.push(JSON.parse(init.body))
    const content = state.replies.shift() ?? JSON.stringify({ steps: ['Pica.', 'Cuece.'], add: [{ name: 'Fideos', quantity: 80, unit: 'g', section: 'Despensa' }], check: [] })
    return Promise.resolve(ok({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: {} }))
  }
  if (u.includes('/auth/v1/user')) return Promise.resolve(ok({ id: 'u1', aud: 'authenticated' }))
  if (u.includes('/rest/v1/household_members')) return Promise.resolve(ok([{ household_id: 'h1' }]))
  if (u.includes('/rest/v1/rpc/ai_take_quota')) {
    state.quotaCalls++
    return Promise.resolve(ok(state.quota))
  }
  return Promise.reject(new Error(`URL inesperada ${u}`))
}

const call = async (body) => {
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = String(b) } }
  const req = {
    method: 'POST',
    url: '/api/complete',
    headers: { host: 'x', authorization: 'Bearer token', 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) },
  }
  await handler(req, res)
  return { status: res.statusCode, body: JSON.parse(res.body) }
}

beforeAll(async () => {
  vi.stubEnv('SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
  handler = (await import('../api/complete.mjs')).default
})
beforeEach(() => {
  state = { quota: true, quotaCalls: 0, deepseek: [], replies: [] }
  vi.stubEnv('DEEPSEEK_API_KEY', 'ds-key')
  vi.stubEnv('DEEPSEEK_BASE_URL', 'https://ds.test')
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const dish = { name: 'Cocido', notes: 'Lleva pollo, verduras, garbanzos y fideos.', servings: 2, ingredients: [{ name: 'Garbanzos', quantity: 400, unit: 'g' }], steps: '' }

it('devuelve pasos e ingredientes que faltan, y gasta una petición', async () => {
  const r = await call(dish)
  expect(r.status).toBe(200)
  expect(r.body.steps).toEqual(['Pica.', 'Cuece.'])
  expect(r.body.add[0].name).toBe('Fideos')
  expect(state.quotaCalls).toBe(1)
  expect(state.deepseek[0].messages[1].content).toContain('- Garbanzos: 400 g')
})

it('sin nombre: 400 sin gastar cupo', async () => {
  const r = await call({ name: '' })
  expect(r.status).toBe(400)
  expect(state.quotaCalls).toBe(0)
})

it('sin cupo: 429', async () => {
  state.quota = false
  const r = await call(dish)
  expect(r.status).toBe(429)
  expect(state.deepseek).toHaveLength(0)
})

it('respuesta ilegible dos veces: BAD_OUTPUT', async () => {
  state.replies.push('nada', '{"steps": []}')
  const r = await call(dish)
  expect(r.body.error).toBe('BAD_OUTPUT')
  expect(state.deepseek).toHaveLength(2)
})
