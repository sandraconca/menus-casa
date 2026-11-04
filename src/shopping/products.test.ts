import { describe, expect, it } from 'vitest'
import { NO_DECISION, type Decision } from './list'
import {
  availableProductIds,
  chooseProduct,
  habitualsToApply,
  isProductAvailable,
  removeProduct,
  visibleChoice,
  weekProductId,
  type Habitual,
  type ProductAvailability,
} from './products'

const h = (ingredient_id: string, product_id: string): Habitual => ({ ingredient_id, product_id, piece_grams: null })
const dec = (patch: Partial<Decision>): Decision => ({ ...NO_DECISION, ...patch })
const available = (...ids: string[]): ProductAvailability[] => ids.map((id) => ({ id, absent_since: null, published: true }))

describe('habitualsToApply', () => {
  const habituals = new Map([['cebolla', h('cebolla', '69089')], ['huevos', h('huevos', '31504')], ['nata', h('nata', 'desaparecido')]])
  const disponibles = available('69089', '31504')

  it('aplica el habitual a las líneas sin elegir', () => {
    expect(habitualsToApply(['cebolla', 'huevos', 'arroz'], new Map(), habituals, disponibles)).toEqual([
      { ingredientId: 'cebolla', productId: '69089' },
      { ingredientId: 'huevos', productId: '31504' },
    ])
  })

  it('no lo aplica si en esta semana se quitó el producto', () => {
    const decisions = new Map([['cebolla', dec({ product_state: 'quitado' })]])
    expect(habitualsToApply(['cebolla'], decisions, habituals, disponibles)).toEqual([])
  })

  it('no toca una elección hecha ni un habitual ya fijado, aunque el habitual haya cambiado', () => {
    const decisions = new Map([
      ['cebolla', dec({ product_state: 'elegido', product_id: 'otra' })],
      ['huevos', dec({ product_state: 'habitual', product_id: 'antiguo' })],
    ])
    expect(habitualsToApply(['cebolla', 'huevos'], decisions, habituals, disponibles)).toEqual([])
  })

  it('una línea con otras decisiones (ya tengo, carro) pero sin producto sí recibe el habitual', () => {
    const decisions = new Map([['cebolla', dec({ have_qty: 1, have_unit: 'ud' })]])
    expect(habitualsToApply(['cebolla'], decisions, habituals, disponibles)).toEqual([{ ingredientId: 'cebolla', productId: '69089' }])
  })

  it('si el habitual no aparece en el catálogo, no se aplica', () => {
    expect(habitualsToApply(['nata'], new Map(), habituals, disponibles)).toEqual([])
  })
})

describe('disponibilidad del producto habitual', () => {
  const productos = [
    { id: '69089', absent_since: null, published: true },
    { id: '31504', absent_since: '2026-10-28T10:00:00Z', published: true },
    { id: '123', absent_since: null, published: false },
  ]

  it('solo cuenta como disponible lo que sigue en la copia y está publicado', () => {
    expect([...availableProductIds(productos)].sort()).toEqual(['69089'])
    expect(isProductAvailable(productos[1])).toBe(false)
    expect(isProductAvailable(productos[2])).toBe(false)
  })

  it('un habitual ausente o no publicado no se aplica a una semana nueva', () => {
    const habituals = new Map([
      ['cebolla', h('cebolla', '69089')],
      ['huevos', h('huevos', '31504')],
      ['nata', h('nata', '123')],
    ])
    // Aunque getProducts siga devolviendo las fichas ausentes/no publicadas, la función las filtra.
    expect(habitualsToApply(['cebolla', 'huevos', 'nata'], new Map(), habituals, productos)).toEqual([
      { ingredientId: 'cebolla', productId: '69089' },
    ])
  })
})

describe('visibleChoice', () => {
  const a = { id: 'a' }
  const b = { id: 'b' }

  it('no deja confirmar una elección que ya no está en los resultados', () => {
    expect(visibleChoice(a, [b])).toBeNull()
    expect(visibleChoice(a, [])).toBeNull()
    expect(visibleChoice(a, null)).toBeNull()
  })

  it('mantiene la elección si sigue visible', () => {
    expect(visibleChoice(a, [b, a])).toBe(a)
    expect(visibleChoice(null, [a])).toBeNull()
  })
})

describe('chooseProduct y removeProduct', () => {
  it('elegir producto guarda el estado «elegido»', () => {
    expect(chooseProduct(NO_DECISION, '6250')).toEqual({ product_id: '6250', product_state: 'elegido' })
  })

  it('cambiar de producto desmarca lo que estaba en el carro', () => {
    const d = dec({ product_id: '6250', product_state: 'elegido', bought: true, bought_qty: 300 })
    expect(chooseProduct(d, '6326')).toEqual({ product_id: '6326', product_state: 'elegido', bought: false, bought_qty: null })
  })

  it('volver a elegir el mismo producto no toca el carro', () => {
    const d = dec({ product_id: '6250', product_state: 'habitual', bought: true, bought_qty: 300 })
    expect(chooseProduct(d, '6250')).toEqual({ product_id: '6250', product_state: 'elegido' })
  })

  it('quitar deja la línea sin producto y marcada como quitada', () => {
    const patch = removeProduct()
    expect(patch).toEqual({ product_id: null, product_state: 'quitado' })
    expect(weekProductId(dec(patch))).toBeNull()
  })

  it('weekProductId solo devuelve producto si está puesto', () => {
    expect(weekProductId(undefined)).toBeNull()
    expect(weekProductId(dec({ product_id: '1', product_state: 'habitual' }))).toBe('1')
  })
})
