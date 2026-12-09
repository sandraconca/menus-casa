// Prueba del servidor «Ideas con IA» ya empaquetado (api/ideas.mjs, npm run build:server) con Supabase
// y DeepSeek simulados: no sale nada a internet.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

let handler
let state
const idea = (name) => ({
  name,
  why: 'Porque sí.',
  minutes: 30,
  slot_fit: 'comida',
  carb: 'legumbre',
  protein: 'legumbre',
  veg_level: 2,
  heaviness: 1,
  effort: 'normal',
  main_ingredient: 'garbanzo',
  tags: [],
  ingredients: [{ name: 'Garbanzos', quantity: 400, unit: 'g', section: 'Despensa' }],
  steps: ['Cocina.'],
})
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function fakeFetch(url, init = {}) {
  const u = String(url)
  if (u.startsWith('https://ds.test/')) {
    state.deepseek.push(JSON.parse(init.body))
    const next = state.replies.shift() ?? { content: JSON.stringify({ ideas: [idea('Bowl nuevo')] }) }
    if (next.status) return Promise.resolve(ok({ error: {} }, next.status))
    return Promise.resolve(ok({ choices: [{ message: { content: next.content }, finish_reason: next.finish ?? 'stop' }], usage: {} }))
  }
  if (u.includes('/auth/v1/user')) return Promise.resolve(state.user ? ok({ id: 'u1', aud: 'authenticated' }) : ok({ msg: 'bad' }, 401))
  if (u.includes('/rest/v1/household_members')) return Promise.resolve(ok([{ household_id: 'h1' }]))
  if (u.includes('/rest/v1/dishes')) {
    return Promise.resolve(
      ok([
        { id: 'd1', name: 'Lentejas', slot_fit: 'comida', carb: 'legumbre', protein: 'legumbre', veg_level: 1, heaviness: 3, effort: 'normal', preference: 2, active: true, role: 'plato' },
        { id: 'd2', name: 'Tempura', slot_fit: 'ambas', carb: 'ninguno', protein: 'ninguna', veg_level: 2, heaviness: 1, effort: 'normal', preference: 1, active: true, role: 'acompanamiento' },
      ]),
    )
  }
  if (u.includes('/rest/v1/ai_preferences')) return Promise.resolve(ok(null))
  if (u.includes('/rest/v1/rpc/ai_take_quota')) {
    state.quotaCalls.push(JSON.parse(init.body))
    return Promise.resolve(ok(state.quota))
  }
  return Promise.reject(new Error(`URL inesperada ${u}`))
}

const call = async (body = {}, auth = 'Bearer token') => {
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = String(b) } }
  const req = {
    method: 'POST',
    url: '/api/ideas',
    headers: { host: 'x', authorization: auth, 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)) },
  }
  await handler(req, res)
  return { status: res.statusCode, body: JSON.parse(res.body) }
}

beforeAll(async () => {
  vi.stubEnv('SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
  handler = (await import('../api/ideas.mjs')).default
})
beforeEach(() => {
  state = { user: true, quota: true, quotaCalls: [], deepseek: [], replies: [] }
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

it('devuelve ideas comprobadas y cuenta la petición', async () => {
  const { status, body } = await call({ slot: 'comida', wish: 'algo tipo bowl' })
  expect(status).toBe(200)
  expect(body.ideas.map((i) => i.name)).toEqual(['Bowl nuevo'])
  expect(state.quotaCalls).toEqual([{ p_household: 'h1', p_limit: 40 }])
  const sent = state.deepseek[0]
  expect(sent.model).toBe('deepseek-flash')
  expect(sent.response_format).toEqual({ type: 'json_object' })
  expect(sent.thinking).toEqual({ type: 'disabled' })
  expect(sent.messages[1].content).toContain('Lentejas')
  expect(sent.messages[1].content).not.toContain('Tempura') // los acompañamientos no cuentan
  expect(sent.messages[1].content).toContain('algo tipo bowl')
})

it('sin sesión no consulta nada', async () => {
  state.user = false
  expect((await call({}, 'Bearer malo')).status).toBe(401)
  expect((await call({}, '')).status).toBe(401)
  expect(state.deepseek).toHaveLength(0)
})

it('respeta el límite diario', async () => {
  state.quota = false
  const { status, body } = await call()
  expect([status, body.error]).toEqual([429, 'DAILY_LIMIT'])
  expect(state.deepseek).toHaveLength(0)
})

it('sin saldo en DeepSeek avisa con NO_BALANCE', async () => {
  state.replies.push({ status: 402 })
  expect((await call()).body.error).toBe('NO_BALANCE')
})

it('reintenta una vez si la respuesta no se puede leer', async () => {
  state.replies.push({ content: '   ' }, { content: JSON.stringify({ ideas: [idea('Lentejas'), idea('Segunda')] }) })
  const { status, body } = await call()
  expect(status).toBe(200)
  expect(body.ideas.map((i) => i.name)).toEqual(['Segunda']) // «Lentejas» ya la tenéis
  expect(state.deepseek).toHaveLength(2)
})

it('si sigue sin poder leerse, BAD_OUTPUT', async () => {
  state.replies.push({ content: '{}' }, { content: 'nada', finish: 'length' })
  expect((await call()).body.error).toBe('BAD_OUTPUT')
})

it('sin clave de DeepSeek, error de configuración', async () => {
  vi.stubEnv('DEEPSEEK_API_KEY', '')
  expect((await call()).body.error).toBe('SERVER_CONFIG')
})
