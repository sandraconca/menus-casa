// Selección de líneas de una propuesta y construcción del cuerpo completo del PUT.
// Funciones puras, compartidas por el servidor y las pruebas.
import type { MercadonaProposal } from './mercadona-proposal'

export type Selection = {
  selectedIds: string[]
  selectedItems: MercadonaProposal['items']
  selectedCost: number | null
  fingerprint: string
}

export type CartLineForBody = { product: { id: string }; quantity: number; sources?: string[] }

export function selectProposal(proposal: MercadonaProposal, selectedIds: string[]): Selection {
  const valid = new Set(
    proposal.items
      .filter((item) => item.state === 'add' || item.state === 'increase')
      .filter((item) => selectedIds.includes(item.productId))
      .map((item) => item.productId),
  )
  const selectedItems = proposal.items.filter((item) => valid.has(item.productId))
  let selectedCost: number | null = 0
  for (const item of selectedItems) {
    if (item.priceTo === null || item.finalQty === null) {
      selectedCost = null
      break
    }
    selectedCost += (item.finalQty - item.cartQty) * item.priceTo
  }
  return {
    selectedIds: [...valid],
    selectedItems,
    selectedCost,
    fingerprint: `${proposal.fingerprint}-${[...valid].sort().join(',')}`,
  }
}

/** El cuerpo parte de todas las líneas del carrito; solo modifica/añade las seleccionadas. */
export function bodyForSelection(
  rawCart: { version: number; lines: CartLineForBody[] },
  selected: Pick<Selection, 'selectedItems'>,
) {
  const lines = rawCart.lines.map((line) => ({
    product_id: line.product.id,
    quantity: line.quantity,
    sources: [...(line.sources ?? [])],
  }))
  for (const item of selected.selectedItems) {
    const existing = lines.find((line) => line.product_id === item.productId)
    if (existing && item.finalQty !== null) existing.quantity = item.finalQty
    else if (!existing && item.finalQty !== null) lines.push({ product_id: item.productId, quantity: item.finalQty, sources: ['+CT'] })
  }
  return { version: rawCart.version, lines }
}
