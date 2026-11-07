// Servidor de la integración: autentica al usuario de Gordi's, valida el hogar, descifra la
// sesión de Mercadona, lee la lista desde Supabase y aplica el carrito completo. Los secretos
// viven en variables de entorno de Vercel; nunca se envían al navegador.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { buildMercadonaProposal } from '../../src/shopping/mercadona-proposal'
import { bodyForSelection, selectProposal } from '../../src/shopping/mercadona-selection'
import { NO_DECISION } from '../../src/shopping/list'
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

type PurchaseItemRow = {
  id: string
  name: string
  section: string
  product_id: string | null
  context: string | null
  status: 'pending' | 'cart' | 'bought'
}

const nameKey = (name: string) =>
  name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')

/** Lee la lista activa permanente, sin exigir menú ni semana. */
export async function loadActiveContext(householdId: string, db: ReturnType<typeof adminClient>) {
  const { data: list, error } = await db
    .from('purchase_lists')
    .select('id,created_at,status')
    .eq('household_id', householdId)
    .eq('status', 'active')
    .maybeSingle()
  if (error) throw new HttpError(500, 'LIST_DB', 'No se pudo leer Próxima compra.')
  if (!list) throw new HttpError(404, 'NO_ACTIVE_LIST', 'Todavía no hay una Próxima compra activa.')
  const { data: rows, error: itemError } = await db
    .from('purchase_list_items')
    .select('id,name,section,product_id,context,status')
    .eq('list_id', list.id)
    .order('created_at')
  if (itemError) throw new HttpError(500, 'LIST_ITEMS', 'No se pudieron leer los artículos.')
  const items = (rows ?? []) as PurchaseItemRow[]
  const productIds = items.flatMap((i) => (i.product_id ? [i.product_id] : []))
  const products = new Map<string, CatalogProduct>()
  if (productIds.length) {
    const { data: catalog } = await db.from('catalog_products').select('*').in('id', [...new Set(productIds)])
    for (const row of catalog ?? []) products.set(String((row as { id: string }).id), row as CatalogProduct)
  }
  const needs = items.map((item) => ({
    ingredient: {
      id: item.id,
      name: item.name,
      name_norm: nameKey(item.name),
      section: item.section,
      is_basic: false,
      aliases: [],
    },
    amounts: [{ unit: 'ud', quantity: 1 }],
    toTaste: false,
    sources: [],
  })) as never[]
  const decisions = new Map(
    items.map((item) => [
      item.id,
      { ...NO_DECISION, product_id: item.product_id, bought: item.status === 'bought' },
    ]),
  ) as Map<string, never>
  return {
    list,
    items,
    needs,
    decisions,
    products,
    weekStart: String(list.created_at).slice(0, 10),
  }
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
  db: ReturnType<typeof adminClient>,
  readDb: ReturnType<typeof adminClient> | any = db,
) {
  const auth = await getMercadonaAuth(householdId, db)
  const context = await loadActiveContext(householdId, readDb)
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
    weekStart: context.weekStart,
    listId: context.list.id,
    customerId: auth.customerId,
    context: 'datania',
    cart,
    needs: context.needs,
    decisions: context.decisions,
    products: context.products,
    currentProducts,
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
