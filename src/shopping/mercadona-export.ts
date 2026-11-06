// Snapshot de diagnóstico de una lista de Gordi's para compararla con el carrito.
// No contiene tokens, cookies ni claves; sí contiene información privada de la compra.
import type { CatalogProduct } from '../mercadona/adapter'
import type { Decision, Extra, Need } from './list'
import type { Equivalence, ManualPurchase } from './purchase'

export type ShoppingSnapshot = {
  schemaVersion: 1
  exportedAt: string
  weekStart: string
  menuId: string
  listId: string
  context: string
  diners: number
  needs: Need[]
  decisions: [string, Decision][]
  products: [string, CatalogProduct][]
  manual: [string, ManualPurchase][]
  equivalences: Equivalence[]
  extras: Extra[]
}

export function buildShoppingSnapshot(input: {
  weekStart: string
  menuId: string
  listId: string
  context: string
  diners: number
  needs: Need[]
  decisions: Map<string, Decision>
  products: Map<string, CatalogProduct>
  manual: Map<string, ManualPurchase>
  equivalences: Map<string, Equivalence>
  extras: Extra[]
}): ShoppingSnapshot {
  if (!input.weekStart || !input.menuId || !input.listId) {
    throw new Error('La lista no está cargada; no se puede exportar.')
  }
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    weekStart: input.weekStart,
    menuId: input.menuId,
    listId: input.listId,
    context: input.context,
    diners: input.diners,
    needs: input.needs,
    decisions: [...input.decisions.entries()],
    products: [...input.products.entries()],
    manual: [...input.manual.entries()],
    equivalences: [...input.equivalences.values()],
    extras: input.extras,
  }
}
