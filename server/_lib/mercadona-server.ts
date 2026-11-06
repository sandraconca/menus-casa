// Servidor de la integración: autentica al usuario de Gordi's, valida el hogar, descifra la
// sesión de Mercadona, lee la lista desde Supabase y aplica el carrito completo. Los secretos
// viven en variables de entorno de Vercel; nunca se envían al navegador.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { buildMercadonaProposal } from '../../src/shopping/mercadona-proposal'
import { bodyForSelection, selectProposal } from '../../src/shopping/mercadona-selection'
import { weekNeeds } from '../../src/shopping/list'
import { equivalenceKey, purchaseKey } from '../../src/shopping/purchase'
import type { CatalogProduct } from '../../src/mercadona/adapter'
import { adaptProduct } from '../../src/mercadona/adapter'
import { getCart, getCurrentProduct, refreshSession } from '../../scripts/mercadona/client.mjs'
import { putCart, verifyApplied } from '../../scripts/mercadona/write-cart.mjs'

const envValue = (name: string) => process.env[name]?.trim() || undefined
const SUPABASE_URL = envValue('SUPABASE_URL') ?? envValue('VITE_SUPABASE_URL')
const SUPABASE_ANON = envValue('SUPABASE_ANON_KEY') ?? envValue('VITE_SUPABASE_ANON_KEY')
// Acepta también el nombre corto que se usa en algunos proyectos de Vercel.
const SUPABASE_SERVICE =
  envValue('SUPABASE_SERVICE_ROLE_KEY') ??
  // Compatibilidad con el nombre escrito sin la E en un proyecto existente.
  envValue('SUPABASE_SERVICE_ROL_KEY') ??
  envValue('SUPABASE_SERVICE_KEY') ??
  envValue('SUPABASE_SERVICE_ROLE')
const TOKEN_KEY = envValue('MERCADONA_TOKEN_KEY')

export class HttpError extends Error {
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

export { json }

export async function withErrors(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.code, message: error.message }, error.status)
    console.error('Mercadona server error:', error instanceof Error ? error.message : error)
    return json({ error: 'SERVER_ERROR', message: 'No se pudo completar la operación.' }, 500)
  }
}

function adminClient() {
  const missing = [
    !SUPABASE_URL ? 'SUPABASE_URL' : null,
    !SUPABASE_SERVICE ? 'SUPABASE_SERVICE_ROLE_KEY' : null,
  ].filter(Boolean)
  if (missing.length) {
    throw new HttpError(500, 'SERVER_CONFIG', `Falta la configuración del servidor: ${missing.join(', ')}.`)
  }
  return createClient(SUPABASE_URL!, SUPABASE_SERVICE!, { auth: { persistSession: false, autoRefreshToken: false } })
}

export async function requireUser(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token || !SUPABASE_URL || !SUPABASE_ANON) throw new HttpError(401, 'AUTH_REQUIRED', 'Inicia sesión en Gordi\'s.')
  const auth = createClient(SUPABASE_URL, SUPABASE_ANON, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await auth.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'AUTH_INVALID', 'La sesión de Gordi\'s no es válida.')
  // La pertenencia se comprueba con la sesión normal y RLS, no con la service role.
  const { data: members, error: memberError } = await auth
    .from('household_members')
    .select('household_id')
    .eq('user_id', data.user.id)
  if (memberError) throw new HttpError(403, 'HOUSEHOLD_ERROR', 'No se pudo verificar el hogar con tu sesión.')
  if (!members?.length) throw new HttpError(403, 'NO_HOUSEHOLD', 'La cuenta no pertenece a ningún hogar.')
  if (members.length > 1) throw new HttpError(403, 'AMBIGUOUS_HOUSEHOLD', 'La cuenta pertenece a más de un hogar.')
  return {
    userId: data.user.id,
    householdId: members[0].household_id as string,
    db: adminClient(),
    userDb: auth,
  }
}

export function encryptionKey(): Buffer {
  if (!TOKEN_KEY) throw new HttpError(500, 'TOKEN_KEY_MISSING', 'Falta MERCADONA_TOKEN_KEY en el servidor.')
  const key = Buffer.from(TOKEN_KEY, 'base64')
  if (key.length !== 32) throw new HttpError(500, 'TOKEN_KEY_INVALID', 'MERCADONA_TOKEN_KEY debe ser una clave de 32 bytes en base64.')
  return key
}

export function encryptToken(value: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `v1.${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`
}

export function decryptToken(value: string): string {
  const [version, ivText, tagText, dataText] = value.split('.')
  if (version !== 'v1' || !ivText || !tagText || !dataText) throw new HttpError(500, 'TOKEN_INVALID', 'La sesión guardada no tiene un formato válido.')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(dataText, 'base64')), decipher.final()]).toString('utf8')
}

export async function sessionStatus(householdId: string, db: ReturnType<typeof adminClient>) {
  const { data, error } = await db.from('mercadona_sessions').select('household_id,updated_at').eq('household_id', householdId).maybeSingle()
  if (error) throw new HttpError(500, 'SESSION_DB', 'No se pudo consultar la conexión de Mercadona.')
  return { connected: Boolean(data), updatedAt: data?.updated_at ?? null }
}

/** Renueva con lease de base de datos y persiste el nuevo refresh token cifrado. */
export async function getMercadonaAuth(householdId: string, db: ReturnType<typeof adminClient>) {
  const { data: row, error } = await db.from('mercadona_sessions').select('encrypted_refresh_token').eq('household_id', householdId).maybeSingle()
  if (error) throw new HttpError(500, 'SESSION_DB', 'No se pudo leer la conexión de Mercadona.')
  if (!row) throw new HttpError(409, 'NOT_CONNECTED', 'Mercadona todavía no está conectada en este hogar.')
  const { data: claimed, error: claimError } = await db.rpc('mercadona_claim_refresh', { p_household: householdId, p_lease_seconds: 45 })
  if (claimError) throw new HttpError(500, 'LEASE_ERROR', 'No se pudo coordinar la renovación de la sesión.')
  if (!claimed) throw new HttpError(409, 'REFRESH_BUSY', 'La sesión se está renovando; vuelve a intentarlo en unos segundos.')
  let auth
  try {
    try {
      auth = await refreshSession(decryptToken(row.encrypted_refresh_token))
    } catch {
      throw new HttpError(401, 'MERCADONA_SESSION', 'La sesión de Mercadona caducó. Vuelve a conectarla.')
    }
    if (auth.refreshToken) {
      const { error: updateError } = await db
        .from('mercadona_sessions')
        .update({ encrypted_refresh_token: encryptToken(auth.refreshToken), updated_at: new Date().toISOString() })
        .eq('household_id', householdId)
      if (updateError) throw new HttpError(500, 'TOKEN_SAVE', 'No se pudo guardar la sesión renovada.')
    }
  } finally {
    await db.rpc('mercadona_release_refresh', { p_household: householdId })
  }
  return auth as { accessToken: string; refreshToken: string; customerId: string }
}

export async function saveMercadonaSession(householdId: string, refreshToken: string, db: ReturnType<typeof adminClient>) {
  const auth = await refreshSession(refreshToken)
  const { error } = await db.from('mercadona_sessions').upsert({
    household_id: householdId,
    encrypted_refresh_token: encryptToken(auth.refreshToken),
    key_version: 1,
    updated_at: new Date().toISOString(),
  })
  if (error) throw new HttpError(500, 'SESSION_SAVE', 'No se pudo guardar la conexión de Mercadona.')
  return { connected: true }
}

type WeekRow = { id: string; week_start: string }
type SlotRow = { date: string; meal: string; status: string; dish_id: string | null; side_dish_id: string | null; locked: boolean }
type DishRow = { id: string; name: string; servings_base: number; ingredients_status: string }
type LinkRow = { dish_id: string; ingredient_id: string; quantity: number | null; unit: string | null; note: string | null; id: string }
type IngredientRow = { id: string; name: string; name_norm: string; section: string; is_basic: boolean; aliases: string[] }
type DecisionRow = Record<string, unknown> & { ingredient_id: string }
type ExtraRow = Record<string, unknown> & { product_id: string | null }
type PurchaseRow = { product_id: string; buy_qty: number; buy_unit: string; buy_format: string; context: string }
type EquivalenceRow = { product_id: string; context: string; format: string; piece_grams: number }

export async function loadGordiContext(householdId: string, weekStart: string, db: ReturnType<typeof adminClient>) {
  const { data: menu, error: menuError } = await db
    .from('weekly_menus')
    .select('id,week_start')
    .eq('household_id', householdId)
    .eq('week_start', weekStart)
    .maybeSingle()
  if (menuError) throw new HttpError(500, 'LIST_DB', 'No se pudo leer la semana.')
  if (!menu) throw new HttpError(404, 'NO_WEEK', 'Esa semana no existe en Gordi\'s.')
  const [{ data: slots }, { data: dishes }, { data: links }, { data: ingredients }, { data: list }] = await Promise.all([
    db.from('menu_slots').select('date,meal,status,dish_id,side_dish_id,locked').eq('menu_id', menu.id),
    db.from('dishes').select('id,name,servings_base,ingredients_status').eq('household_id', householdId),
    db.from('dish_ingredients').select('id,dish_id,ingredient_id,quantity,unit,note').eq('household_id', householdId),
    db.from('ingredients').select('id,name,name_norm,section,is_basic,aliases').eq('household_id', householdId),
    db.from('shopping_lists').select('id,menu_id,diners').eq('menu_id', menu.id).maybeSingle(),
  ])
  if (!list) throw new HttpError(404, 'NO_LIST', 'La lista de esa semana aún no existe.')
  const [{ data: decisions }, { data: extras }, { data: purchases }, { data: equivalences }] = await Promise.all([
    db.from('shopping_list_ingredients').select('*').eq('list_id', list.id),
    db.from('shopping_list_extras').select('*').eq('list_id', list.id),
    db.from('shopping_purchases').select('*').eq('list_id', list.id),
    db.from('product_equivalences').select('*').eq('household_id', householdId),
  ])
  if (!slots || !dishes || !links || !ingredients) throw new HttpError(500, 'LIST_DATA', 'Faltan datos de la lista.')

  const slotsForWeek = (slots as SlotRow[]).map((s) => ({
    date: s.date,
    meal: s.meal as 'comida' | 'cena',
    status: s.status as 'planificado' | 'fuera' | 'libre',
    dishId: s.dish_id,
    sideDishId: s.side_dish_id,
    locked: s.locked,
  }))
  const dishMap = new Map((dishes as DishRow[]).map((d) => [d.id, d]))
  const ingredientMap = new Map((ingredients as IngredientRow[]).map((i) => [i.id, i]))
  const needs = weekNeeds(slotsForWeek, dishMap as never, links as never, ingredientMap as never, list.diners ?? 2)
  const decisionMap = new Map<string, any>(
    (decisions as DecisionRow[]).map((row) => {
      const { ingredient_id, ...decision } = row
      return [ingredient_id, decision]
    }),
  )
  const extraRows = (extras as ExtraRow[]) ?? []
  const productsById = new Map<string, CatalogProduct>()
  const productIds = [
    ...[...decisionMap.values()].flatMap((d: { product_id?: string | null }) => (d.product_id ? [d.product_id] : [])),
    ...extraRows.flatMap((e) => (e.product_id ? [e.product_id] : [])),
    ...((purchases as PurchaseRow[]) ?? []).map((p) => p.product_id),
  ]
  if (productIds.length) {
    const { data: catalog } = await db.from('catalog_products').select('*').in('id', [...new Set(productIds)])
    for (const row of catalog ?? []) productsById.set(String((row as { id: string }).id), row as CatalogProduct)
  }
  const manual = new Map(
    ((purchases as PurchaseRow[]) ?? []).map((p) => [
      purchaseKey(list.id, p.context, p.product_id),
      { qty: Number(p.buy_qty), unit: p.buy_unit as never, format: p.buy_format },
    ]),
  )
  const equivalenceMap = new Map(
    ((equivalences as EquivalenceRow[]) ?? []).map((e) => [
      equivalenceKey(e.context, e.product_id),
      { productId: e.product_id, context: e.context, format: e.format, pieceGrams: Number(e.piece_grams) },
    ]),
  )
  const extraPurchases = extraRows.flatMap((e) => {
    if (!e.product_id || !(Number(e.buy_qty) > 0) || !e.buy_unit || !e.buy_format) return []
    const product = productsById.get(e.product_id)
    return product
      ? [{ id: String(e.id), name: String(e.name), section: String(e.section), product, qty: Number(e.buy_qty), unit: e.buy_unit as never, format: String(e.buy_format) }]
      : []
  })
  const boughtExtraIds = new Set(
    extraRows
      .filter((e) => e.bought && e.buy_qty !== null && e.bought_qty !== null && Number(e.buy_qty) <= Number(e.bought_qty))
      .map((e) => String(e.id)),
  )
  const pendingExtras = extraRows
    .filter((e) => !e.product_id || !(Number(e.buy_qty) > 0) || !e.buy_unit || !e.buy_format)
    .map((e) => ({ name: String(e.name), reason: 'extra manual sin producto de Mercadona asociado' }))
  return { menu, list, needs, decisions: decisionMap, products: productsById, manual, equivalences: equivalenceMap, extras: extraPurchases, boughtExtraIds, pendingExtras }
}

async function currentProductsFor(auth: { accessToken: string; customerId: string }, productIds: string[], imported: Map<string, CatalogProduct>) {
  const result = new Map<string, CatalogProduct>()
  for (const id of [...new Set(productIds)]) {
    const raw = await getCurrentProduct({ accessToken: auth.accessToken, productId: id, deviceId: randomUUID() })
    if (!raw) continue
    const base = imported.get(id)
    const adapted = adaptProduct(raw, {
      context: base?.context ?? 'datania',
      categoryId: base?.category_id ?? 0,
      category: base?.category ?? '',
      priceDate: new Date().toISOString().slice(0, 10),
    })
    if (adapted.ok) result.set(id, adapted.product)
  }
  return result
}

export async function buildCloudProposal(
  householdId: string,
  weekStart: string,
  db: ReturnType<typeof adminClient>,
  readDb: ReturnType<typeof adminClient> | any = db,
) {
  const auth = await getMercadonaAuth(householdId, db)
  const context = await loadGordiContext(householdId, weekStart, readDb)
  const deviceId = randomUUID()
  let rawCart
  try {
    rawCart = await getCart({ accessToken: auth.accessToken, customerId: auth.customerId, deviceId })
  } catch {
    throw new HttpError(401, 'MERCADONA_SESSION', 'Mercadona rechazó la sesión. Vuelve a conectarla.')
  }
  const ids = [...context.products.keys()]
  const currentProducts = await currentProductsFor(auth, ids, context.products)
  const cart = {
    id: String(rawCart.id),
    version: Number(rawCart.version),
    summary: { total: rawCart.summary?.total ?? null },
    lines: (rawCart.lines ?? []).map((line: Record<string, unknown>) => {
      const product = (line.product ?? {}) as Record<string, unknown>
      const id = String(product.id)
      const current = currentProducts.get(id)
      return {
        product: {
          id,
          name: current?.name ?? String(product.display_name ?? product.name ?? id),
          price: Number((product.price_instructions as { unit_price?: unknown } | undefined)?.unit_price ?? current?.pack_price ?? null),
          packaging: current?.packaging ?? (product.packaging as string | null) ?? null,
          published: current?.published ?? product.published !== false,
        },
        quantity: Number(line.quantity),
        sources: Array.isArray(line.sources) ? line.sources as string[] : [],
      }
    }),
  }
  const proposal = buildMercadonaProposal({
    weekStart,
    listId: context.list.id,
    customerId: auth.customerId,
    context: 'datania',
    cart,
    needs: context.needs,
    decisions: context.decisions,
    products: context.products,
    currentProducts,
    manual: context.manual,
    equivalences: context.equivalences,
    extras: context.extras,
    boughtExtraIds: context.boughtExtraIds,
    pendingExtras: context.pendingExtras,
  })
  return { auth, context, rawCart, proposal, currentProducts, deviceId }
}

export const selectionOf = selectProposal

export function proposalResponse(
  built: Awaited<ReturnType<typeof buildCloudProposal>>,
  selectedIds?: string[],
) {
  const allSelectable = built.proposal.items
    .filter((item) => item.state === 'add' || item.state === 'increase')
    .map((item) => item.productId)
  const selected = selectProposal(built.proposal, selectedIds ?? allSelectable)
  const totalProposed =
    built.proposal.totalCurrent !== null && selected.selectedCost !== null
      ? Math.round((built.proposal.totalCurrent + selected.selectedCost) * 100) / 100
      : null
  return {
    weekStart: built.proposal.weekStart,
    listId: built.proposal.listId,
    accountRef: built.proposal.accountRef,
    cartVersion: built.proposal.version,
    fingerprint: selected.fingerprint,
    items: built.proposal.items.map((item) => ({
      ...item,
      thumbnailUrl: built.currentProducts.get(item.productId)?.thumbnail_url ?? null,
    })),
    selectedIds: selected.selectedIds,
    selectedCost: selected.selectedCost,
    pending: built.proposal.pending,
    foreignLines: built.proposal.foreignLines,
    priceChanges: built.proposal.priceChanges,
    totalCurrent: built.proposal.totalCurrent,
    totalProposed,
    partial: built.proposal.partial || selected.selectedCost === null,
    counts: built.proposal.counts,
  }
}

export { bodyForSelection, getCart, putCart, verifyApplied }
