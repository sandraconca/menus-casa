import { describe, expect, it } from 'vitest'
import {
  AmbiguousWriteError,
  CartConflictError,
  CartValidationError,
  WriteValidationError,
  buildPlan,
  classifyWriteError,
  putCart,
  verifyApplied,
} from './write-cart.mjs'

const fixedProduct = {
  id: '24528',
  display_name: 'Noodles ficticios',
  packaging: null,
  price_instructions: { selling_method: 0 },
}
const fruitProduct = {
  id: '8177',
  display_name: 'Fruta ficticia',
  packaging: 'Pieza',
  price_instructions: { selling_method: 0 },
}
const line = (product = fixedProduct, quantity = 1, sources = ['+CT']) => ({ product, quantity, sources })
const cartWith = (lines, patch = {}) => ({
  id: 'cart-ficticio',
  version: 7,
  open_order_id: null,
  products_count: lines.length,
  lines,
  ...patch,
})
const base = { customerId: 'cuenta-ficticia', productId: '24528', finalQuantity: 2 }

describe('buildPlan', () => {
  it('pasa de 1 a 2 y conserva todas las líneas y sus sources', () => {
    const plan = buildPlan({ ...base, cart: cartWith([line(), line({ ...fixedProduct, id: 'otro' }, 3, ['+CT', 'manual'])]) })
    expect(plan.changed).toBe(true)
    expect(plan.currentQuantity).toBe(1)
    expect(plan.finalQuantity).toBe(2)
    expect(plan.body.version).toBe(7)
    expect(plan.body.lines).toEqual([
      { product_id: '24528', quantity: 2, sources: ['+CT'] },
      { product_id: 'otro', quantity: 3, sources: ['+CT', 'manual'] },
    ])
    expect(plan.fingerprint).toMatch(/^[a-f0-9]{16}$/)
    expect(plan.accountRef).toMatch(/^[a-f0-9]{8}$/)
  })

  it('es idempotente: si la cantidad final ya está, no propone cambio', () => {
    const plan = buildPlan({ ...base, finalQuantity: 1, cart: cartWith([line()]) })
    expect(plan.changed).toBe(false)
    expect(plan.body.lines).toEqual([{ product_id: '24528', quantity: 1, sources: ['+CT'] }])
  })

  it('permite añadir a un carrito vacío, con una línea nueva', () => {
    const plan = buildPlan({ ...base, cart: cartWith([]), product: fixedProduct })
    expect(plan.changed).toBe(true)
    expect(plan.body.lines).toEqual([{ product_id: '24528', quantity: 2, sources: ['+CT'] }])
    expect(plan.body.lines.length).toBeGreaterThan(0)
  })

  it('vincula la huella a cuenta, carrito, versión, producto y cantidad', () => {
    const one = buildPlan({ ...base, cart: cartWith([line()]) })
    const otherAccount = buildPlan({ ...base, customerId: 'otra-cuenta', cart: cartWith([line()]) })
    const otherVersion = buildPlan({ ...base, cart: cartWith([line()], { version: 8 }) })
    const otherFinal = buildPlan({ ...base, finalQuantity: 3, cart: cartWith([line()]) })
    expect(new Set([one.fingerprint, otherAccount.fingerprint, otherVersion.fingerprint, otherFinal.fingerprint]).size).toBe(4)
  })

  it('rechaza cantidades no enteras, cero o negativas', () => {
    for (const finalQuantity of [0, -1, 1.5]) {
      expect(() => buildPlan({ ...base, finalQuantity, cart: cartWith([line()]) })).toThrow(CartValidationError)
    }
  })

  it('rechaza un producto por pieza en la primera prueba', () => {
    expect(() => buildPlan({ ...base, productId: '8177', cart: cartWith([line(fruitProduct)]) })).toThrow(CartValidationError)
  })

  it('se detiene si hay un pedido abierto', () => {
    expect(() => buildPlan({ ...base, cart: cartWith([line()], { open_order_id: 'order-1' }) })).toThrow(CartValidationError)
  })

  it('rechaza líneas sin sources o duplicadas', () => {
    expect(() => buildPlan({ ...base, cart: cartWith([line(fixedProduct, 1, null)]) })).toThrow(CartValidationError)
    expect(() => buildPlan({ ...base, cart: cartWith([line(), line()]) })).toThrow(CartValidationError)
  })

  it('rechaza un alta sin metadatos de producto', () => {
    expect(() => buildPlan({ ...base, cart: cartWith([]) })).toThrow(CartValidationError)
  })
})

describe('clasificación de errores de escritura', () => {
  it('distingue un 400 de validación de un conflicto de versión', () => {
    expect(classifyWriteError(400, { detail: 'cantidad no válida' })).toBe('validation')
    expect(classifyWriteError(400, { detail: 'version conflict: expected 7' })).toBe('conflict')
    expect(classifyWriteError(409, {})).toBe('conflict')
  })

  it('no interpreta cualquier 400 como conflicto', () => {
    expect(classifyWriteError(400, { detail: 'campo inválido' })).toBe('validation')
  })
})

describe('putCart', () => {
  const state = { customerId: 'cuenta-ficticia', accessToken: 'access-ficticio', deviceId: 'device-ficticio' }
  const body = { version: 7, lines: [{ product_id: '24528', quantity: 2, sources: ['+CT'] }] }
  const response = (status, text) => ({ ok: status >= 200 && status < 300, status, text: async () => text })

  it('hace un único PUT con el cuerpo exacto', async () => {
    let call
    const result = await putCart({
      state,
      body,
      fetchImpl: async (url, init) => {
        call = { url, init }
        return response(200, JSON.stringify({ version: 8 }))
      },
    })
    expect(call.url).toContain('/customers/cuenta-ficticia/cart/')
    expect(call.init.method).toBe('PUT')
    expect(JSON.parse(call.init.body)).toEqual(body)
    expect(result).toEqual({ version: 8 })
  })

  it('lanza conflicto sin reintentar', async () => {
    let calls = 0
    await expect(
      putCart({
        state,
        body,
        fetchImpl: async () => {
          calls += 1
          return response(409, JSON.stringify({ detail: 'version conflict' }))
        },
      }),
    ).rejects.toBeInstanceOf(CartConflictError)
    expect(calls).toBe(1)
  })

  it('distingue un rechazo de validación', async () => {
    await expect(
      putCart({ state, body, fetchImpl: async () => response(400, JSON.stringify({ detail: 'cantidad no válida' })) }),
    ).rejects.toBeInstanceOf(WriteValidationError)
  })

  it('no reintenta un timeout: lo marca como ambiguo', async () => {
    let calls = 0
    await expect(
      putCart({
        state,
        body,
        fetchImpl: async () => {
          calls += 1
          throw new Error('timeout ficticio')
        },
      }),
    ).rejects.toBeInstanceOf(AmbiguousWriteError)
    expect(calls).toBe(1)
  })
})

describe('verifyApplied', () => {
  const body = { version: 7, lines: [{ product_id: '24528', quantity: 2, sources: ['+CT'] }] }
  it('confirma el estado exacto', () => {
    expect(verifyApplied(body, cartWith([line(fixedProduct, 2)]))).toBe('applied')
  })
  it('distingue no aplicado y cambio inesperado', () => {
    expect(verifyApplied(body, cartWith([line(fixedProduct, 1)]))).toBe('ambiguous')
    expect(verifyApplied(body, cartWith([line(fixedProduct, 3)]))).toBe('ambiguous')
    expect(verifyApplied(body, cartWith([line({ ...fixedProduct, id: 'otro' })], { version: 8 }))).toBe('not-applied')
  })
})
