import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AccessDeniedError,
  ConfigurationError,
  RateLimitedError,
  SessionExpiredError,
  UnexpectedResponseError,
  getCart,
  readCart,
  refreshSession,
  summarizeCart,
} from './client.mjs'

const dirs = []
const tempSession = (token = 'refresh-de-prueba') => {
  const dir = mkdtempSync(join(tmpdir(), 'mercadona-test-'))
  dirs.push(dir)
  const file = join(dir, '.session.json')
  writeFileSync(file, JSON.stringify({ refreshToken: token }), { mode: 0o600 })
  return file
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

const cart = {
  products_count: 3,
  summary: { total: '12.50' },
  lines: [
    { quantity: 2, product: { id: '1001', display_name: 'Producto envasado ficticio' } },
    { quantity: 1, product: { id: '23086.2', display_name: 'Multipack ficticio' } },
    { quantity: 0.35, product: { id: '3003', display_name: 'Producto a peso ficticio' } },
  ],
}

describe('refreshSession', () => {
  it('envía solo el refresh token y devuelve los tokens y el cliente', async () => {
    const calls = []
    const result = await refreshSession('refresh-ficticio', {
      fetchImpl: async (url, init) => {
        calls.push({ url, init })
        return response(200, { access_token: 'access-ficticio', refresh_token: 'refresh-rotado', customer_id: 'cliente-ficticio' })
      },
    })
    expect(result).toEqual({ accessToken: 'access-ficticio', refreshToken: 'refresh-rotado', customerId: 'cliente-ficticio' })
    expect(calls).toHaveLength(1)
    expect(calls[0].init.method).toBe('POST')
    expect(JSON.parse(calls[0].init.body)).toEqual({ refresh_token: 'refresh-ficticio' })
  })

  it('trata 400/401/403 como sesión caducada', async () => {
    for (const status of [400, 401, 403]) {
      await expect(refreshSession('x', { fetchImpl: async () => response(status, {}) })).rejects.toBeInstanceOf(SessionExpiredError)
    }
  })

  it('distingue el límite de peticiones', async () => {
    await expect(refreshSession('x', { fetchImpl: async () => response(429, {}) })).rejects.toBeInstanceOf(RateLimitedError)
  })

  it('rechaza una renovación sin customer_id', async () => {
    await expect(
      refreshSession('x', { fetchImpl: async () => response(200, { access_token: 'a', refresh_token: 'r' }) }),
    ).rejects.toBeInstanceOf(UnexpectedResponseError)
  })
})

describe('getCart', () => {
  it('hace solo GET y manda el cliente y el dispositivo', async () => {
    let call
    const result = await getCart({
      accessToken: 'access-ficticio',
      customerId: 'cliente-ficticio',
      deviceId: 'dispositivo-ficticio',
      fetchImpl: async (url, init) => {
        call = { url, init }
        return response(200, cart)
      },
    })
    expect(result).toEqual(cart)
    expect(call.url).toContain('/customers/cliente-ficticio/cart/')
    expect(call.init.method).toBe('GET')
    expect(call.init.headers['X-Customer-Device-Id']).toBe('dispositivo-ficticio')
    expect(call.init.headers.Authorization).toBe('Bearer access-ficticio')
  })

  it('distingue sesión caducada, acceso denegado y respuesta inesperada', async () => {
    await expect(
      getCart({ accessToken: 'a', customerId: 'c', fetchImpl: async () => response(401, {}) }),
    ).rejects.toBeInstanceOf(SessionExpiredError)
    await expect(
      getCart({ accessToken: 'a', customerId: 'c', fetchImpl: async () => response(403, {}) }),
    ).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(
      getCart({ accessToken: 'a', customerId: 'c', fetchImpl: async () => response(200, { lines: null }) }),
    ).rejects.toBeInstanceOf(UnexpectedResponseError)
  })
})

describe('summarizeCart', () => {
  it('mantiene la cantidad como unidades de venta y lee el total si existe', () => {
    const result = summarizeCart(cart)
    expect(result.productsCount).toBe(3)
    expect(result.total).toBe(12.5)
    expect(result.totalIsAvailable).toBe(true)
    expect(result.lines[0]).toMatchObject({
      productId: '1001',
      name: 'Producto envasado ficticio',
      quantity: 2,
      quantityUnit: 'unidad de venta',
    })
    expect(result.lines[2].quantity).toBe(0.35)
  })

  it('limita la muestra y la marca como truncada', () => {
    const result = summarizeCart(cart, { limit: 1 })
    expect(result.shown).toBe(1)
    expect(result.truncated).toBe(true)
  })
})

describe('readCart', () => {
  it('renueva, guarda el token rotado y lee el carrito sin escribir en él', async () => {
    const file = tempSession('refresh-viejo')
    const calls = []
    const result = await readCart({
      sessionFile: file,
      fetchImpl: async (url, init) => {
        calls.push({ url, method: init.method })
        if (url.endsWith('/auth/tokens/')) {
          return response(200, { access_token: 'access-nuevo', refresh_token: 'refresh-nuevo', customer_id: 'cliente-ficticio' })
        }
        return response(200, cart)
      },
    })
    expect(result.productsCount).toBe(3)
    expect(calls.map((c) => c.method)).toEqual(['POST', 'GET'])
    expect(calls.some((c) => c.method === 'PUT' || c.method === 'DELETE' || c.method === 'PATCH')).toBe(false)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ refreshToken: 'refresh-nuevo' })
  })

  it('falla claramente si no hay configuración', async () => {
    await expect(readCart({ env: {}, sessionFile: tempSession('') })).rejects.toBeInstanceOf(ConfigurationError)
  })
})
