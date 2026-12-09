// Prueba del servidor «Importar receta» ya empaquetado (api/import.mjs, npm run build:server) con
// Supabase, TikTok, una web y DeepSeek simulados: no sale nada a internet.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

let handler
let state
const recipe = {
  name: 'Pasta con nata y longaniza',
  why: 'Pasta cremosa de diario.',
  minutes: 35,
  slot_fit: 'comida',
  carb: 'pasta',
  protein: 'procesada',
  veg_level: 1,
  heaviness: 3,
  effort: 'normal',
  main_ingredient: 'pasta',
  tags: [],
  ingredients: [{ name: 'Pasta', quantity: 200, unit: 'g', section: 'Despensa' }],
  steps: ['Dora la longaniza.', 'Mezcla con la pasta.'],
}
const ok = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html', ...headers } })
const tiktokPage = (item) =>
  `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({
    __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } },
  })}</script>`

function fakeFetch(url, init = {}) {
  const u = String(url)
  state.urls.push(u)
  if (u.startsWith('https://ds.test/')) {
    state.deepseek.push(JSON.parse(init.body))
    const content = state.replies.shift() ?? JSON.stringify({ ideas: [recipe] })
    return Promise.resolve(ok({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: {} }))
  }
  if (u === 'https://vm.tiktok.com/ZNabc/') return Promise.resolve(html('', 301, { location: 'https://www.tiktok.com/@diegodoal/video/76?_r=1' }))
  if (u === 'https://www.tiktok.com/@diegodoal/video/76?_r=1' || u === 'https://www.tiktok.com/@diegodoal/video/76') {
    return Promise.resolve(
      html(
        tiktokPage({
          desc: 'Pasta con nata - 250g de pasta',
          author: { uniqueId: 'diegodoal' },
          video: { subtitleInfos: [{ LanguageCodeName: 'spa-ES', Source: 'ASR', Url: 'https://cdn.tiktok.test/s.vtt' }] },
        }),
      ),
    )
  }
  if (u === 'https://cdn.tiktok.test/s.vtt') return Promise.resolve(new Response('WEBVTT\n\n00:00.000 --> 00:01.000\ndorando esa carne\n'))
  if (u === 'https://www.tiktok.com/@negyyna/video/77') {
    return Promise.resolve(html(tiktokPage({ desc: 'Level: Easy', imagePost: { title: 'Marry me pasta', images: [{}] } })))
  }
  if (u === 'https://recetas.test/lentejas') {
    return Promise.resolve(
      html(`<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', name: 'Lentejas', recipeIngredient: ['300 g de lentejas'], recipeInstructions: ['Cuece.'] })}</script>`),
    )
  }
  if (u === 'https://recetas.test/a-dentro') return Promise.resolve(html('', 302, { location: 'http://192.168.1.1/admin' }))
  if (u.includes('/auth/v1/user')) return Promise.resolve(ok({ id: 'u1', aud: 'authenticated' }))
  if (u.includes('/rest/v1/household_members')) return Promise.resolve(ok([{ household_id: 'h1' }]))
  if (u.includes('/rest/v1/ai_preferences')) return Promise.resolve(ok(null))
  if (u.includes('/rest/v1/rpc/ai_take_quota')) {
    state.quotaCalls++
    return Promise.resolve(ok(state.quota))
  }
  return Promise.reject(new Error(`URL inesperada ${u}`))
}

const call = async (input) => {
  const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v }, end(b) { this.body = String(b) } }
  const req = {
    method: 'POST',
    url: '/api/import',
    headers: { host: 'x', authorization: 'Bearer token', 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ input })) },
  }
  await handler(req, res)
  return { status: res.statusCode, body: JSON.parse(res.body) }
}

beforeAll(async () => {
  vi.stubEnv('SUPABASE_URL', 'https://sb.test')
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service')
  handler = (await import('../api/import.mjs')).default
})
beforeEach(() => {
  state = { quota: true, quotaCalls: 0, deepseek: [], replies: [], urls: [] }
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

it('TikTok: sigue el enlace corto y manda descripción y subtítulos a la IA', async () => {
  const r = await call('Mira https://vm.tiktok.com/ZNabc/')
  expect(r.status).toBe(200)
  expect(r.body.recipe.name).toBe('Pasta con nata y longaniza')
  expect(r.body.recipe.source).toBe('https://tiktok.com/@diegodoal/video/76')
  const user = state.deepseek[0].messages[1].content
  expect(user).toContain('TikTok de @diegodoal')
  expect(user).toContain('250g de pasta')
  expect(user).toContain('dorando esa carne')
  expect(state.quotaCalls).toBe(1)
})

it('carrusel sin receta en el texto: avisa de que aún no lee las fotos', async () => {
  const r = await call('https://www.tiktok.com/@negyyna/photo/77?is_from_webapp=1')
  expect(r.status).toBe(422)
  expect(r.body.error).toBe('CAROUSEL')
  expect(state.quotaCalls).toBe(0)
  expect(state.deepseek).toHaveLength(0)
})

it('web con receta estándar', async () => {
  const r = await call('https://recetas.test/lentejas')
  expect(r.status).toBe(200)
  expect(state.deepseek[0].messages[1].content).toContain('- 300 g de lentejas')
})

it('texto pegado: no abre ninguna web', async () => {
  const r = await call('Pasta con nata: 250 g de pasta, una cebolla, longaniza, nata y dos yemas. Dora, mezcla y sirve.')
  expect(r.status).toBe(200)
  expect(state.urls.some((u) => u.includes('tiktok') || u.includes('recetas.test'))).toBe(false)
})

it('no sigue redirecciones hacia direcciones internas ni gasta cupo', async () => {
  const r = await call('https://recetas.test/a-dentro')
  expect(r.status).toBe(400)
  expect(state.urls).not.toContain('http://192.168.1.1/admin')
  expect(state.quotaCalls).toBe(0)
})

it('sin cupo: 429 sin llamar a la IA', async () => {
  state.quota = false
  const r = await call('https://recetas.test/lentejas')
  expect(r.status).toBe(429)
  expect(state.deepseek).toHaveLength(0)
})

it('sin receta: NO_RECIPE', async () => {
  state.replies.push('{"ideas": []}')
  const r = await call('https://recetas.test/lentejas')
  expect(r.body.error).toBe('NO_RECIPE')
})
