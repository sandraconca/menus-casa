// Planificación y aplicación de un único cambio de cantidad en el carrito de Mercadona.
// La aplicación está desactivada por defecto: requiere --apply y la huella exacta de la vista previa.
import { createHash } from 'node:crypto'
import { MERCADONA_API } from './client.mjs'

export class CartWriteError extends Error {
  constructor(message, { code = 'WRITE_ERROR', status = null, details = null, cause = undefined } = {}) {
    super(message, { cause })
    this.name = this.constructor.name
    this.code = code
    this.status = status
    this.details = details
  }
}

export class CartValidationError extends CartWriteError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'VALIDATION' })
  }
}

export class CartConflictError extends CartWriteError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'CONFLICT' })
  }
}

export class WriteValidationError extends CartWriteError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'WRITE_VALIDATION' })
  }
}

export class AmbiguousWriteError extends CartWriteError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'AMBIGUOUS' })
  }
}

const sha = (value, length = 16) => createHash('sha256').update(value).digest('hex').slice(0, length)

function productIdOf(line) {
  const raw = line?.product?.id ?? line?.product_id
  return raw === undefined || raw === null ? null : String(raw)
}

function normalizeLine(line) {
  const productId = productIdOf(line)
  if (!productId) throw new CartValidationError('Hay una línea sin identificador de producto.')
  const quantity = Number(line?.quantity)
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new CartValidationError(`La línea ${productId} no tiene una cantidad positiva.`)
  }
  if (!Array.isArray(line?.sources) || line.sources.some((source) => typeof source !== 'string')) {
    throw new CartValidationError(`La línea ${productId} no trae sources utilizables; no se enviará una lista incompleta.`)
  }
  return { productId, quantity, sources: [...line.sources] }
}

export function normalizeCart(cart) {
  if (!cart || typeof cart !== 'object' || !Array.isArray(cart.lines)) {
    throw new CartValidationError('La respuesta del carrito no contiene líneas.')
  }
  const lines = cart.lines.map(normalizeLine)
  const ids = new Set()
  for (const line of lines) {
    if (ids.has(line.productId)) throw new CartValidationError(`El producto ${line.productId} aparece duplicado en el carrito.`)
    ids.add(line.productId)
  }
  return lines
}

function assertFixedPackage(product, productId) {
  if (!product || typeof product !== 'object') {
    throw new CartValidationError(`No se pudo validar el formato del producto ${productId}; no se escribe.`)
  }
  const selling = product.price_instructions?.selling_method ?? product.selling_method
  if (selling !== undefined && selling !== null && String(selling) !== '0') {
    throw new CartValidationError(`El producto ${productId} no es de envase fijo (selling_method=${selling}).`)
  }
  if (String(product.packaging ?? '').toLowerCase() === 'pieza') {
    throw new CartValidationError(`El producto ${productId} se vende por pieza; no se usa en la primera prueba de escritura.`)
  }
}

function productName(product, fallback) {
  return (
    (typeof product?.display_name === 'string' && product.display_name.trim()) ||
    (typeof product?.name === 'string' && product.name.trim()) ||
    fallback
  )
}

/**
 * Construye una propuesta inmutable. No hace ninguna petición.
 * `finalQuantity` es una cantidad final absoluta, nunca un incremento.
 */
export function buildPlan({ cart, customerId, productId, finalQuantity, product = null }) {
  if (!customerId || typeof customerId !== 'string') throw new CartValidationError('Falta customer_id para vincular la propuesta.')
  if (!cart?.id) throw new CartValidationError('El carrito no trae id; no se puede vincular la propuesta.')
  const version = Number(cart.version)
  if (!Number.isInteger(version)) throw new CartValidationError('El carrito no trae una version numérica utilizable.')
  if (cart.open_order_id !== null && cart.open_order_id !== undefined) {
    throw new CartValidationError('Hay un pedido abierto en el carrito; no se escribe.')
  }
  if (!Number.isInteger(finalQuantity) || finalQuantity <= 0) {
    throw new CartValidationError('La cantidad final debe ser un entero positivo de unidades de venta.')
  }
  const targetId = String(productId)
  const lines = normalizeCart(cart)
  const existing = lines.find((line) => line.productId === targetId)
  const metadata = existing ? cart.lines.find((line) => productIdOf(line) === targetId)?.product : product
  assertFixedPackage(metadata, targetId)
  if (existing) assertFixedPackage(metadata, targetId)

  const bodyLines = lines.map((line) => ({
    product_id: line.productId,
    quantity: line.productId === targetId ? finalQuantity : line.quantity,
    sources: [...line.sources],
  }))
  if (!existing) bodyLines.push({ product_id: targetId, quantity: finalQuantity, sources: ['+CT'] })
  if (bodyLines.length === 0) throw new CartValidationError('El cuerpo no puede quedar vacío.')

  const currentQuantity = existing?.quantity ?? 0
  const changed = !existing || currentQuantity !== finalQuantity
  const body = { version, lines: bodyLines }
  const fingerprint = sha(
    JSON.stringify({
      customerId,
      cartId: String(cart.id),
      version,
      productId: targetId,
      currentQuantity,
      finalQuantity,
      lines: bodyLines,
    }),
  )
  return {
    cartId: String(cart.id),
    accountRef: sha(customerId, 8),
    version,
    productId: targetId,
    productName: productName(metadata, targetId),
    currentQuantity,
    finalQuantity,
    unit: 'unidad de venta',
    changed,
    body,
    fingerprint,
    lineCountBefore: lines.length,
    lineCountAfter: bodyLines.length,
  }
}

/** Producto público para poder validar un alta en un carrito vacío. */
export async function getPublicProduct(productId, { fetchImpl = fetch, baseUrl = MERCADONA_API } = {}) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/products/${encodeURIComponent(productId)}/?lang=es`, {
      method: 'GET',
      headers: { Accept: 'application/json', 'Accept-Language': 'es' },
      redirect: 'manual',
    })
  } catch (error) {
    throw new CartValidationError('No se pudo validar el producto nuevo en el catálogo público.', { cause: error })
  }
  if (!response.ok) {
    throw new CartValidationError(`El producto ${productId} no se pudo validar en el catálogo público (HTTP ${response.status}).`)
  }
  const product = await response.json()
  if (!product || typeof product !== 'object') throw new CartValidationError('El producto público no tiene un formato utilizable.')
  return product
}

function conflictFrom(status, details) {
  if (status === 409) return true
  if (status !== 400) return false
  const text = JSON.stringify(details ?? '').toLowerCase()
  return /version/.test(text) && /(conflict|cambi|desactualiz|expected|actual|outdated|stale|optimista)/.test(text)
}

/** PUT del carrito completo. No reintenta nada. */
export async function putCart({ state, body, fetchImpl = fetch, baseUrl = MERCADONA_API }) {
  let response
  try {
    response = await fetchImpl(`${baseUrl}/customers/${encodeURIComponent(state.customerId)}/cart/`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'es',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.accessToken}`,
        'X-Customer-Device-Id': state.deviceId,
      },
      body: JSON.stringify(body),
      redirect: 'manual',
    })
  } catch (error) {
    throw new AmbiguousWriteError('No se pudo confirmar la escritura por un error de red o timeout. No se reintenta automáticamente.', {
      cause: error,
    })
  }

  let details = null
  const text = await response.text().catch(() => '')
  if (text) {
    try {
      details = JSON.parse(text)
    } catch {
      details = text.slice(0, 500)
    }
  }

  if (response.status === 401) {
    throw new CartWriteError('La sesión caducó durante la escritura.', { code: 'SESSION_EXPIRED', status: 401, details })
  }
  if (response.status === 403) {
    throw new CartWriteError('La cuenta no tiene permiso para escribir este carrito.', { code: 'ACCESS_DENIED', status: 403, details })
  }
  if (response.status === 429) {
    throw new CartWriteError('Mercadona ha limitado las peticiones; no se reintenta.', { code: 'RATE_LIMITED', status: 429, details })
  }
  if (conflictFrom(response.status, details)) {
    throw new CartConflictError('La versión del carrito ya no es la misma; no se aplica el cuerpo aprobado. Relee y vuelve a proponer.', {
      status: response.status,
      details,
    })
  }
  if (response.status === 400) {
    throw new WriteValidationError('Mercadona rechazó la escritura por validación; no se interpreta como conflicto ni se reintenta.', {
      status: 400,
      details,
    })
  }
  if (!response.ok) {
    throw new CartWriteError(`Mercadona respondió ${response.status} al escribir. No se reintenta.`, {
      code: 'WRITE_ERROR',
      status: response.status,
      details,
    })
  }
  return details
}

/** Compara el estado leído después del PUT con el cuerpo aprobado. */
export function verifyApplied(body, cart) {
  let lines
  try {
    lines = normalizeCart(cart)
  } catch {
    return 'ambiguous'
  }
  const current = lines.map((line) => ({ product_id: line.productId, quantity: line.quantity, sources: line.sources }))
  const expected = body.lines
  if (JSON.stringify(current) === JSON.stringify(expected)) return 'applied'
  const target = expected.find((line) => !current.some((c) => c.product_id === line.product_id))
  if (target) return 'not-applied'
  const quantitiesMatch = expected.every((line) => {
    const c = current.find((x) => x.product_id === line.product_id)
    return c && c.quantity === line.quantity && JSON.stringify(c.sources) === JSON.stringify(line.sources)
  })
  return quantitiesMatch && current.length === expected.length ? 'applied' : 'ambiguous'
}

/** Clasificación exportada para pruebas; no hace peticiones. */
export function classifyWriteError(status, details) {
  if (conflictFrom(status, details)) return 'conflict'
  if (status === 400) return 'validation'
  if (status === 401) return 'session'
  if (status === 403) return 'access'
  if (status === 429) return 'rate-limit'
  return 'unexpected'
}
