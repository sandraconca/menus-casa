// Adaptador mínimo de solo lectura para el carrito de Mercadona.
// No importa React ni Supabase y no contiene ninguna operación de escritura.
import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MERCADONA_API = 'https://tienda.mercadona.es/api'
export const defaultSessionFile = resolve(dirname(fileURLToPath(import.meta.url)), '.session.json')

export class MercadonaError extends Error {
  constructor(message, { code = 'UNEXPECTED', status = null, cause = undefined } = {}) {
    super(message, { cause })
    this.name = this.constructor.name
    this.code = code
    this.status = status
  }
}

export class ConfigurationError extends MercadonaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'CONFIGURATION' })
  }
}

export class SessionExpiredError extends MercadonaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'SESSION_EXPIRED' })
  }
}

export class AccessDeniedError extends MercadonaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'ACCESS_DENIED' })
  }
}

export class RateLimitedError extends MercadonaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'RATE_LIMITED' })
  }
}

export class UnexpectedResponseError extends MercadonaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'UNEXPECTED_RESPONSE' })
  }
}

function readStoredSession(file) {
  try {
    const raw = readFileSync(file, 'utf8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') throw new Error('no es un objeto')
    return parsed
  } catch (error) {
    if (error?.code === 'ENOENT') return {}
    if (error instanceof SyntaxError) throw new ConfigurationError(`El archivo de sesión no es JSON válido: ${file}`)
    throw new ConfigurationError(`No se pudo leer el archivo de sesión: ${file}`, { cause: error })
  }
}

/** Carga el refresh token del archivo local o de una variable de entorno local. */
export function loadSession({ env = process.env, sessionFile = defaultSessionFile } = {}) {
  const file = env.MERCADONA_SESSION_FILE ? resolve(env.MERCADONA_SESSION_FILE) : resolve(sessionFile)
  const stored = readStoredSession(file)
  const refreshToken = (env.MERCADONA_REFRESH_TOKEN ?? stored.refreshToken ?? '').trim()
  if (!refreshToken) {
    throw new ConfigurationError(
      'No hay refresh token de Mercadona. Copia scripts/mercadona/session.example.json a scripts/mercadona/.session.json y pega el token localmente.',
    )
  }
  return { refreshToken, sessionFile: file }
}

function saveRotatedToken(sessionFile, refreshToken) {
  const temp = `${sessionFile}.tmp`
  try {
    writeFileSync(temp, `${JSON.stringify({ refreshToken }, null, 2)}\n`, { mode: 0o600 })
    renameSync(temp, sessionFile)
    try {
      chmodSync(sessionFile, 0o600)
    } catch {
      // Windows puede ignorar los permisos POSIX; el archivo sigue fuera de Git.
    }
  } catch (error) {
    throw new ConfigurationError('No se pudo guardar el refresh token renovado. No se ha consultado el carrito.', {
      cause: error,
    })
  }
}

async function jsonOrThrow(response, context) {
  try {
    return await response.json()
  } catch (error) {
    throw new UnexpectedResponseError(`${context}: la respuesta no es JSON válido.`, {
      status: response.status,
      cause: error,
    })
  }
}

/**
 * Renueva la sesión con el refresh token. Este endpoint solo cambia tokens;
 * no toca el carrito. El refresh token rota y hay que guardar el nuevo.
 */
export async function refreshSession(refreshToken, { fetchImpl = fetch, baseUrl = MERCADONA_API } = {}) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/auth/tokens/`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Accept-Language': 'es',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      redirect: 'manual',
    })
  } catch (error) {
    throw new UnexpectedResponseError('No se pudo conectar con Mercadona.', { cause: error })
  }

  if (response.status === 400 || response.status === 401 || response.status === 403) {
    throw new SessionExpiredError('La sesión de Mercadona ha caducado o no es válida. Vuelve a obtener el refresh token.', {
      status: response.status,
    })
  }
  if (response.status === 429) {
    throw new RateLimitedError('Mercadona ha limitado las peticiones. Espera antes de volver a probar.', {
      status: response.status,
    })
  }
  if (!response.ok) {
    throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al renovar la sesión.`, {
      status: response.status,
    })
  }

  const data = await jsonOrThrow(response, 'Renovación de sesión')
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.access_token !== 'string' ||
    !data.access_token ||
    typeof data.customer_id !== 'string' ||
    !data.customer_id
  ) {
    throw new UnexpectedResponseError('La renovación no devolvió access_token y customer_id utilizables.')
  }
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : refreshToken,
    customerId: data.customer_id,
  }
}

/** Ficha actual de un producto con la sesión de la cuenta; no modifica nada. */
export async function getCurrentProduct({ accessToken, productId, deviceId = randomUUID(), fetchImpl = fetch, baseUrl = MERCADONA_API }) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/products/${encodeURIComponent(productId)}/?lang=es`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'es',
        Authorization: `Bearer ${accessToken}`,
        'X-Customer-Device-Id': deviceId,
      },
      redirect: 'manual',
    })
  } catch (error) {
    throw new UnexpectedResponseError('No se pudo consultar la ficha actual del producto.', { cause: error })
  }
  if (response.status === 401) throw new SessionExpiredError('La sesión caducó al consultar un producto.', { status: 401 })
  if (response.status === 403) throw new AccessDeniedError('La cuenta no tiene acceso a la ficha del producto.', { status: 403 })
  if (response.status === 429) throw new RateLimitedError('Mercadona ha limitado las peticiones de fichas.', { status: 429 })
  if (response.status === 404) return null
  if (!response.ok) throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al consultar un producto.`, { status: response.status })
  const product = await jsonOrThrow(response, 'Ficha de producto')
  if (!product || typeof product !== 'object') throw new UnexpectedResponseError('La ficha del producto no tiene un formato utilizable.')
  return product
}

/** Lee el carrito. Nunca hace PUT/POST sobre el carrito ni crea pedidos. */
export async function getCart({ accessToken, customerId, deviceId = randomUUID(), fetchImpl = fetch, baseUrl = MERCADONA_API }) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/customers/${encodeURIComponent(customerId)}/cart/`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'es',
        Authorization: `Bearer ${accessToken}`,
        'X-Customer-Device-Id': deviceId,
      },
      redirect: 'manual',
    })
  } catch (error) {
    throw new UnexpectedResponseError('No se pudo conectar con Mercadona al leer el carrito.', { cause: error })
  }

  if (response.status === 401) {
    throw new SessionExpiredError('Mercadona rechazó la sesión al leer el carrito.', { status: 401 })
  }
  if (response.status === 403) {
    throw new AccessDeniedError('La cuenta no tiene acceso a este carrito.', { status: 403 })
  }
  if (response.status === 429) {
    throw new RateLimitedError('Mercadona ha limitado las peticiones. Espera antes de volver a probar.', { status: 429 })
  }
  if (!response.ok) {
    throw new UnexpectedResponseError(`Mercadona respondió ${response.status} al leer el carrito.`, {
      status: response.status,
    })
  }

  const cart = await jsonOrThrow(response, 'Lectura del carrito')
  if (!cart || typeof cart !== 'object' || !Array.isArray(cart.lines)) {
    throw new UnexpectedResponseError('La respuesta del carrito no contiene una lista de líneas.')
  }
  return cart
}

function numberOrNull(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return null
}

/** Resume sin interpretar las unidades de cantidad ni inventar totales. */
export function summarizeCart(cart, { limit = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20))
  const rawLines = Array.isArray(cart?.lines) ? cart.lines : []
  const lines = rawLines.slice(0, safeLimit).map((line) => {
    const product = line?.product && typeof line.product === 'object' ? line.product : {}
    const name =
      (typeof product.display_name === 'string' && product.display_name.trim()) ||
      (typeof product.name === 'string' && product.name.trim()) ||
      '(sin nombre)'
    return {
      productId: product.id !== undefined && product.id !== null ? String(product.id) : null,
      name,
      quantity: numberOrNull(line?.quantity),
      quantityRaw: line?.quantity ?? null,
      quantityUnit: 'unidad de venta',
    }
  })
  const summary = cart?.summary && typeof cart.summary === 'object' ? cart.summary : {}
  const total = numberOrNull(summary.total) ?? numberOrNull(summary.total_price) ?? numberOrNull(cart?.total)
  return {
    productsCount: numberOrNull(cart?.products_count) ?? rawLines.length,
    shown: lines.length,
    truncated: rawLines.length > safeLimit,
    lines,
    total,
    totalIsAvailable: total !== null,
  }
}

/**
 * Flujo de lectura completo: cargar configuración local, renovar sesión y leer el carrito.
 * Devuelve también el estado necesario para una futura escritura, pero no imprime ni guarda
 * datos del carrito.
 */
export async function readCartState({ env = process.env, sessionFile = defaultSessionFile, fetchImpl = fetch } = {}) {
  const session = loadSession({ env, sessionFile })
  const auth = await refreshSession(session.refreshToken, { fetchImpl })
  if (auth.refreshToken !== session.refreshToken) {
    saveRotatedToken(session.sessionFile, auth.refreshToken)
  }
  const deviceId = randomUUID()
  const cart = await getCart({
    accessToken: auth.accessToken,
    customerId: auth.customerId,
    deviceId,
    fetchImpl,
  })
  return { cart, customerId: auth.customerId, accessToken: auth.accessToken, deviceId, sessionFile: session.sessionFile }
}

/**
 * Flujo de lectura resumida. Es el que usa el diagnóstico y no expone credenciales ni
 * identificadores de cuenta.
 */
export async function readCart({ env = process.env, sessionFile = defaultSessionFile, fetchImpl = fetch, limit = 20 } = {}) {
  const { cart } = await readCartState({ env, sessionFile, fetchImpl })
  return summarizeCart(cart, { limit })
}
