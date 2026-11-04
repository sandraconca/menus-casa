import { describe, expect, it } from 'vitest'
import { NO_DECISION, type Decision } from './list'
import { chooseProduct, habitualsToApply, removeProduct, weekProductId, type Habitual } from './products'

const h = (ingredient_id: string, product_id: string): Habitual => ({ ingredient_id, product_id, piece_grams: null })
const dec = (patch: Partial<Decision>): Decision => ({ ...NO_DECISION, ...patch })

describe('habitualsToApply', () => {
  const habituals = new Map([['cebolla', h('cebolla', '69089')], ['huevos', h('huevos', '31504')], ['nata', h('nata', 'desaparecido')]])
  const known = new Set(['69089', '31504'])

  it('aplica el habitual a las líneas sin elegir', () => {
    expect(habitualsToApply(['cebolla', 'huevos', 'arroz'], new Map(), habituals, known)).toEqual([
      { ingredientId: 'cebolla', productId: '69089' },
      { ingredientId: 'huevos', productId: '31504' },
    ])
  })

  it('no lo aplica si en esta semana se quitó el producto', () => {
    const decisions = new Map([['cebolla', dec({ product_state: 'quitado' })]])
    expect(habitualsToApply(['cebolla'], decisions, habituals, known)).toEqual([])
  })

  it('no toca una elección hecha ni un habitual ya fijado, aunque el habitual haya cambiado', () => {
    const decisions = new Map([
      ['cebolla', dec({ product_state: 'elegido', product_id: 'otra' })],
      ['huevos', dec({ product_state: 'habitual', product_id: 'antiguo' })],
    ])
    expect(habitualsToApply(['cebolla', 'huevos'], decisions, habituals, known)).toEqual([])
  })

  it('una línea con otras decisiones (ya tengo, carro) pero sin producto sí recibe el habitual', () => {
    const decisions = new Map([['cebolla', dec({ have_qty: 1, have_unit: 'ud' })]])
    expect(habitualsToApply(['cebolla'], decisions, habituals, known)).toEqual([{ ingredientId: 'cebolla', productId: '69089' }])
  })

  it('si el habitual no aparece en el catálogo, no se aplica', () => {
    expect(habitualsToApply(['nata'], new Map(), habituals, known)).toEqual([])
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
