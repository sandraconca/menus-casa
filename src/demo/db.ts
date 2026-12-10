// Supabase de mentira para la demo: imita la API REST de PostgREST que usa supabase-js, con las tablas en
// memoria y guardadas en localStorage. Solo cubre lo que pide la app (filtros, orden, upsert, índices
// únicos y la función finish_purchase_list). Nada sale del navegador.
import { DEMO_HOUSEHOLD } from './flag'
import { seedDemo, type Tables } from './seed'

type Row = Record<string, unknown>
type Unique = { cols: string[]; where?: (r: Row) => boolean }

const STORAGE_KEY = 'menu-para-dos-demo-v1'

/** Índices únicos de las migraciones que la app usa para detectar duplicados (error 23505). */
const UNIQUE: Record<string, Unique[]> = {
  dishes: [{ cols: ['household_id', 'name'] }],
  ingredients: [{ cols: ['household_id', 'name_norm'] }],
  dish_ingredients: [{ cols: ['dish_id', 'ingredient_id'] }],
  weekly_menus: [{ cols: ['household_id', 'week_start'] }],
  menu_slots: [{ cols: ['menu_id', 'date', 'meal'] }],
  default_slots: [{ cols: ['household_id', 'weekday', 'meal'] }],
  shopping_lists: [{ cols: ['menu_id'] }],
  shopping_list_ingredients: [{ cols: ['list_id', 'ingredient_id'] }],
  household_products: [{ cols: ['household_id', 'ingredient_id'] }],
  ai_preferences: [{ cols: ['household_id'] }],
  purchase_lists: [{ cols: ['household_id'], where: (r) => r.status === 'active' }],
  purchase_list_items: [
    { cols: ['list_id', 'product_id'], where: (r) => r.product_id != null },
    { cols: ['list_id', 'name_key'], where: (r) => r.product_id == null },
  ],
  purchase_favorites: [{ cols: ['household_id', 'product_id'] }],
}

/** Valores por defecto de las columnas (los que pone Postgres al insertar). */
const DEFAULTS: Record<string, Row> = {
  dishes: { active: true, ingredients_status: 'pendiente', servings_base: 2, recipe_steps: null, tags: [], notes: null, role: 'plato', preference: 1, ai_created_at: null },
  ingredients: { is_basic: false, aliases: [] },
  dish_ingredients: { quantity: null, unit: null, note: null },
  weekly_menus: { seed: null, score: null },
  menu_slots: { status: 'planificado', dish_id: null, side_dish_id: null, locked: false },
  rules: { active: true },
  shopping_lists: { diners: 2 },
  shopping_list_ingredients: { have_all: false, bought: false },
  shopping_list_extras: { section: 'Otros', bought: false },
  purchase_lists: { status: 'active', completed_at: null },
  purchase_list_items: { section: 'Otros', status: 'pending', product_id: null, context: null },
  purchase_favorites: { section: 'Otros' },
}

let tables: Tables | null = null

function db(): Tables {
  if (tables) return tables
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) tables = JSON.parse(saved) as Tables
  } catch {
    tables = null
  }
  if (!tables) {
    tables = seedDemo(new Date())
    save()
  }
  return tables
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tables))
  } catch {
    // Sin espacio o en modo privado: la demo sigue en memoria.
  }
}

/** «Restablecer la demo»: borra los cambios y vuelve a los datos de ejemplo. */
export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY)
  tables = null
}

const table = (name: string): Row[] => (db()[name] ??= [])

// ---- filtros de PostgREST ---------------------------------------------------------------------------

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

const parseValue = (v: string) => (v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v)

function likeToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*')
  return new RegExp(`^${escaped}$`, 'is')
}

function splitList(text: string): string[] {
  const inner = text.replace(/^\(|\)$/g, '')
  const out: string[] = []
  let current = ''
  let quoted = false
  for (const ch of inner) {
    if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) {
      out.push(current)
      current = ''
    } else current += ch
  }
  out.push(current)
  return out
}

function condition(column: string, expr: string): (r: Row) => boolean {
  const m = expr.match(/^(not\.)?(eq|neq|gt|gte|lt|lte|in|is|ilike|like|cs)\.(.*)$/s)
  if (!m) return () => true
  const [, not, op, v] = m
  const test = (r: Row): boolean => {
    const x = r[column]
    switch (op) {
      case 'eq':
        return String(x) === v
      case 'neq':
        return String(x) !== v
      case 'gt':
        return String(x) > v && x != null
      case 'gte':
        return x != null && String(x) >= v
      case 'lt':
        return x != null && String(x) < v
      case 'lte':
        return x != null && String(x) <= v
      case 'is':
        return x === parseValue(v) || (v === 'null' && x === undefined)
      case 'in':
        return splitList(v).includes(String(x))
      case 'ilike':
      case 'like':
        return likeToRegExp(v).test(String(x ?? ''))
      case 'cs': {
        const wanted = v.startsWith('{') ? v.slice(1, -1).split(',') : (JSON.parse(v) as string[])
        return Array.isArray(x) && wanted.every((w) => x.includes(w))
      }
      default:
        return true
    }
  }
  return not ? (r) => !test(r) : test
}

function filters(params: URLSearchParams): (r: Row) => boolean {
  const tests: ((r: Row) => boolean)[] = []
  for (const [key, raw] of params) {
    if (RESERVED.has(key)) continue
    if (key === 'or') {
      const parts = splitList(raw).map((p) => {
        const dot = p.indexOf('.')
        return condition(p.slice(0, dot), p.slice(dot + 1))
      })
      tests.push((r) => parts.some((t) => t(r)))
    } else tests.push(condition(key, raw))
  }
  return (r) => tests.every((t) => t(r))
}

function sortRows(rows: Row[], order: string | null): Row[] {
  if (!order) return rows
  const keys = order.split(',').map((o) => {
    const [col, dir = 'asc', nulls] = o.split('.')
    return { col, desc: dir === 'desc', nullsFirst: nulls ? nulls === 'nullsfirst' : dir === 'desc' }
  })
  return [...rows].sort((a, b) => {
    for (const { col, desc, nullsFirst } of keys) {
      const x = a[col]
      const y = b[col]
      if (x == null && y == null) continue
      if (x == null) return nullsFirst ? -1 : 1
      if (y == null) return nullsFirst ? 1 : -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es')
      if (c !== 0) return desc ? -c : c
    }
    return 0
  })
}

// ---- respuestas --------------------------------------------------------------------------------------

const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  new Response(data === undefined ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

const pgError = (status: number, code: string, message: string) => json(status, { code, message, details: null, hint: null })

const sameKey = (a: Row, b: Row, cols: string[]) => cols.every((c) => String(a[c]) === String(b[c]))

function conflictWith(name: string, rows: Row[], row: Row, cols?: string[]): Row | undefined {
  if (cols) return rows.find((r) => sameKey(r, row, cols))
  for (const u of UNIQUE[name] ?? []) {
    if (u.where && !u.where(row)) continue
    const hit = rows.find((r) => (!u.where || u.where(r)) && sameKey(r, row, u.cols))
    if (hit) return hit
  }
  return row.id ? rows.find((r) => r.id === row.id) : undefined
}

function insert(name: string, body: Row[], prefer: string, onConflict: string[] | undefined): Row[] | Response {
  const rows = table(name)
  const now = new Date().toISOString()
  const upsert = prefer.includes('resolution=')
  const ignore = prefer.includes('resolution=ignore-duplicates')
  const out: Row[] = []
  for (const input of body) {
    const row: Row = {
      id: crypto.randomUUID(),
      household_id: DEMO_HOUSEHOLD,
      created_at: now,
      updated_at: now,
      ...DEFAULTS[name],
      ...input,
    }
    const existing = conflictWith(name, rows, row, upsert ? onConflict : undefined)
    if (existing) {
      if (ignore) continue
      if (!upsert) return pgError(409, '23505', `duplicate key value violates unique constraint on ${name}`)
      Object.assign(existing, input, { updated_at: now })
      out.push(existing)
    } else {
      rows.push(row)
      out.push(row)
    }
  }
  return out
}

/** finish_purchase_list (0018): cierra la lista, abre otra y pasa los pendientes. */
function finishPurchaseList(args: { p_list: string; p_bought: string[] }): Response {
  const lists = table('purchase_lists')
  const items = table('purchase_list_items')
  const list = lists.find((l) => l.id === args.p_list && l.status === 'active')
  if (!list) return pgError(400, 'P0001', 'lista activa no encontrada o sin permiso')
  const now = new Date().toISOString()
  for (const it of items) if (it.list_id === list.id && args.p_bought?.includes(String(it.id))) Object.assign(it, { status: 'bought', updated_at: now })
  Object.assign(list, { status: 'completed', completed_at: now })
  const next: Row = { id: crypto.randomUUID(), household_id: list.household_id, status: 'active', completed_at: null, created_at: now }
  lists.push(next)
  for (const it of items.filter((i) => i.list_id === list.id && i.status !== 'bought')) {
    items.push({ ...it, id: crypto.randomUUID(), list_id: next.id, status: 'pending', created_at: now, updated_at: now })
  }
  save()
  return json(200, next.id)
}

async function readBody(init?: RequestInit): Promise<unknown> {
  const body = init?.body
  if (body == null) return null
  const text = typeof body === 'string' ? body : await new Response(body).text()
  return text ? JSON.parse(text) : null
}

/** El `fetch` que recibe supabase-js en la demo. */
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : null
  const url = new URL(request ? request.url : String(input))
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
  const headers = new Headers(init?.headers ?? request?.headers)
  const path = url.pathname

  if (!path.startsWith('/rest/v1/')) return json(200, {})
  if (method === 'OPTIONS') return json(200, undefined)

  const body = await readBody(init)
  if (path.startsWith('/rest/v1/rpc/')) {
    const fn = path.slice('/rest/v1/rpc/'.length)
    if (fn === 'finish_purchase_list') return finishPurchaseList(body as { p_list: string; p_bought: string[] })
    return pgError(400, 'PGRST202', `La función ${fn} no está disponible en la demo`)
  }

  const name = path.slice('/rest/v1/'.length)
  const params = url.searchParams
  const where = filters(params)
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  const prefer = headers.get('prefer') ?? ''
  const wantsRows = prefer.includes('return=representation')

  if (method === 'GET' || method === 'HEAD') {
    let rows = sortRows(table(name).filter(where), params.get('order'))
    const total = rows.length
    const offset = Number(params.get('offset') ?? 0)
    const limit = params.get('limit')
    rows = rows.slice(offset, limit ? offset + Number(limit) : undefined)
    if (single) return rows.length === 1 ? json(200, rows[0]) : pgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned')
    const range = { 'content-range': `${rows.length ? `${offset}-${offset + rows.length - 1}` : '*'}/${total}` }
    return method === 'HEAD' ? new Response(null, { status: 200, headers: range }) : json(200, rows, range)
  }

  let result: Row[]
  if (method === 'POST') {
    const list = (Array.isArray(body) ? body : [body]) as Row[]
    const inserted = insert(name, list, prefer, params.get('on_conflict')?.split(','))
    if (inserted instanceof Response) return inserted
    result = inserted
  } else if (method === 'PATCH') {
    const now = new Date().toISOString()
    result = table(name).filter(where)
    for (const r of result) Object.assign(r, body as Row, { updated_at: now })
  } else if (method === 'DELETE') {
    const rows = table(name)
    result = rows.filter(where)
    db()[name] = rows.filter((r) => !where(r))
  } else {
    return pgError(405, 'PGRST000', 'Método no admitido')
  }
  save()
  if (single) return result.length === 1 ? json(200, result[0]) : pgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned')
  return wantsRows ? json(method === 'POST' ? 201 : 200, result) : new Response(null, { status: method === 'POST' ? 201 : 204 })
}
