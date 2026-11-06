import { describe, expect, it } from 'vitest'
import type { MercadonaProposal } from './mercadona-proposal'
import { bodyForSelection, selectProposal } from './mercadona-selection'

const item = (patch: Partial<MercadonaProposal['items'][number]>) => ({
  productId: 'p',
  name: 'Producto',
  format: 'Paquete',
  requiredQty: 2,
  cartQty: 1,
  finalQty: 2,
  state: 'increase' as const,
  reason: null,
  priceFrom: 2,
  priceTo: 2,
  priceChanged: false,
  ...patch,
})
const proposal = {
  weekStart: '2026-11-02',
  listId: 'l',
  accountRef: 'a',
  cartId: 'c',
  version: 1,
  items: [item({}), item({ productId: 'covered', state: 'covered', cartQty: 3, finalQty: 3 })],
  pending: [],
  bought: [],
  foreignLines: [],
  priceChanges: [],
  totalCurrent: 2,
  totalProposed: 4,
  partial: false,
  counts: { add: 0, increase: 1, covered: 1, pending: 0 },
  fingerprint: 'base',
} as MercadonaProposal

describe('selectProposal', () => {
  it('solo selecciona líneas add/increase válidas y calcula el coste añadido', () => {
    const selected = selectProposal(proposal, ['p', 'covered', 'desconocido'])
    expect(selected.selectedIds).toEqual(['p'])
    expect(selected.selectedCost).toBe(2)
    expect(selected.fingerprint).toContain('p')
    expect(selected.fingerprint).not.toContain('covered')
  })

  it('marca el coste como desconocido si falta un precio', () => {
    const selected = selectProposal({ ...proposal, items: [item({ priceTo: null })] }, ['p'])
    expect(selected.selectedCost).toBeNull()
  })
})

describe('bodyForSelection', () => {
  it('conserva todas las líneas y añade o aumenta solo la selección', () => {
    const selected = selectProposal(proposal, ['p'])
    const body = bodyForSelection(
      {
        version: 7,
        lines: [
          { product: { id: 'p' }, quantity: 1, sources: ['+CT'] },
          { product: { id: 'ajeno' }, quantity: 3, sources: ['+NA'] },
        ],
      },
      selected,
    )
    expect(body.version).toBe(7)
    expect(body.lines).toEqual([
      { product_id: 'p', quantity: 2, sources: ['+CT'] },
      { product_id: 'ajeno', quantity: 3, sources: ['+NA'] },
    ])
  })

  it('añade una línea nueva sin eliminar las ajenas', () => {
    const selected = selectProposal({ ...proposal, items: [item({ productId: 'nuevo', state: 'add', cartQty: 0 })] }, ['nuevo'])
    const body = bodyForSelection({ version: 1, lines: [{ product: { id: 'ajeno' }, quantity: 1, sources: [] }] }, selected)
    expect(body.lines).toEqual([
      { product_id: 'ajeno', quantity: 1, sources: [] },
      { product_id: 'nuevo', quantity: 2, sources: ['+CT'] },
    ])
  })
})
