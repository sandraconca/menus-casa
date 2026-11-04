// Ayudas para artículos añadidos a mano con producto del catálogo (D5).
// No crean ingredientes ni platos: solo deciden sección y cantidad inicial de compra.
import type { CatalogProduct } from '../mercadona/adapter'
import type { Section } from '../lib/recipes'
import type { PurchaseUnit } from './purchase'

/** Sección de la lista a partir de la categoría del catálogo. */
export function sectionForCategory(category: string | null): Section {
  const c = (category ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (c.startsWith('fruta y verdura')) return 'Fruta y verdura'
  if (c.startsWith('carne') || c.startsWith('marisco y pescado')) return 'Carne y pescado'
  if (c.startsWith('charcuteria') || c.startsWith('huevos, leche')) return 'Refrigerados'
  if (c.startsWith('congelados')) return 'Congelados'
  if (/^(arroz|conservas|aceite|panaderia|cereales|azucar|bodega|aperitivos)/.test(c)) return 'Despensa'
  return 'Otros'
}

function granelBase(p: CatalogProduct): PurchaseUnit {
  const f = (p.size_format ?? '').toLowerCase()
  if (f === 'l' || f === 'ml') return 'ml'
  if (f === 'ud') return 'ud'
  return 'g'
}

/** Unidad y cantidad inicial sensata para el primer envase o peso a granel. */
export function defaultExtraQuantity(p: CatalogProduct): { unit: PurchaseUnit; qty: number } {
  if (p.selling_method !== 'granel') return { unit: 'envases', qty: 1 }
  const unit = granelBase(p)
  const f = (p.size_format ?? '').toLowerCase()
  const factor = f === 'kg' || f === 'l' ? 1000 : 1
  const min = p.min_amount !== null ? p.min_amount * factor : null
  const step = p.step !== null ? p.step * factor : null
  const qty = min && min > 0 ? min : step && step > 0 ? step : unit === 'ud' ? 1 : 100
  return { unit, qty: Math.round(qty * 1000) / 1000 }
}

export function extraQuantityText(qty: number, unit: PurchaseUnit): string {
  if (unit === 'envases') return `${qty} ${qty === 1 ? 'envase' : 'envases'}`
  return `${qty.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false })} ${unit}`
}
