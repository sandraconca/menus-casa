// Producto de Mercadona de cada línea de la lista (paso C2). Funciones PURAS, con tests.
//
// En cada semana, la línea guarda su propio producto (product_state):
//   null      sin elegir: si el hogar tiene habitual para ese ingrediente, se aplica y se guarda
//   habitual  se puso el habitual; queda fijo aunque luego el habitual cambie
//   elegido   elegido a mano para esta semana
//   quitado   quitado a mano: el habitual ya no vuelve a esta semana
import type { Decision } from './list'

export type ProductState = 'habitual' | 'elegido' | 'quitado'

/** Producto habitual de un ingrediente (household_products). */
export type Habitual = { ingredient_id: string; product_id: string; piece_grams: number | null }

/**
 * Habituales que hay que fijar en esta semana: líneas sin estado de producto, con habitual, y
 * cuyo producto está en el catálogo (si no aparece, no se aplica y la línea se queda sin elegir).
 */
export function habitualsToApply(
  ingredientIds: Iterable<string>,
  decisions: Map<string, Decision>,
  habituals: Map<string, Habitual>,
  known: Set<string>,
): { ingredientId: string; productId: string }[] {
  const out: { ingredientId: string; productId: string }[] = []
  for (const ingredientId of ingredientIds) {
    if (decisions.get(ingredientId)?.product_state) continue
    const h = habituals.get(ingredientId)
    if (h && known.has(h.product_id)) out.push({ ingredientId, productId: h.product_id })
  }
  return out
}

/** Cambios al elegir producto. Si cambia de producto, lo que estaba en el carro deja de contar. */
export function chooseProduct(decision: Decision, productId: string, state: 'elegido' | 'habitual' = 'elegido'): Partial<Decision> {
  const patch: Partial<Decision> = { product_id: productId, product_state: state }
  if (decision.bought && decision.product_id !== productId) Object.assign(patch, { bought: false, bought_qty: null })
  return patch
}

/** «Quitar»: sin producto esta semana, y sin que vuelva el habitual al recargar. */
export function removeProduct(): Partial<Decision> {
  return { product_id: null, product_state: 'quitado' }
}

/** Producto de la línea esta semana (null también si se quitó). */
export const weekProductId = (d: Decision | undefined) =>
  d && (d.product_state === 'habitual' || d.product_state === 'elegido') ? d.product_id : null
