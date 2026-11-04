// Textos de un producto del catálogo: «1,80 € · Paquete de 500 g · 3,60 €/kg».
import type { CatalogProduct } from './adapter'

export type ProductLike = Pick<
  CatalogProduct,
  | 'packaging'
  | 'selling_method'
  | 'size'
  | 'size_format'
  | 'approx_size'
  | 'total_units'
  | 'is_pack'
  | 'step'
  | 'pack_price'
  | 'reference_price'
  | 'reference_unit'
>

const number = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 3, useGrouping: false })

export const euro = (n: number) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** 0,5 kg → «500 g»; 1,5 l → «1,5 l»; 12 ud → «12 ud». */
export function sizeText(size: number | null, format: string | null): string | null {
  if (size === null || !format) return null
  const f = format.toLowerCase()
  if (f === 'kg') return size < 1 ? `${number(size * 1000)} g` : `${number(size)} kg`
  if (f === 'l') return size < 1 ? `${number(size * 1000)} ml` : `${number(size)} l`
  return `${number(size)} ${f}`
}

/** «Paquete de 500 g», «Bandeja de ≈ 560 g», «Pack de 6 · 480 g», «A granel». */
export function formatText(p: ProductLike): string {
  if (p.selling_method === 'granel') return 'A granel'
  const size = sizeText(p.size, p.size_format)
  const approx = p.approx_size ? '≈ ' : ''
  const kind = p.packaging ?? (p.is_pack && p.total_units ? `Pack de ${p.total_units}` : 'Envase')
  return size ? `${kind} de ${approx}${size}` : kind
}

/** «3,60 €/kg», «3,05 €/docena». */
export function referenceText(p: ProductLike): string | null {
  if (p.reference_price === null || !p.reference_unit) return null
  return `${euro(p.reference_price)}/${p.reference_unit}`
}

/** Precio del envase y precio por medida, separados: «1,80 € · Paquete de 500 g · 3,60 €/kg». */
export function offerText(p: ProductLike): string {
  const parts: string[] = []
  if (p.selling_method === 'granel') {
    parts.push(p.step ? `A granel, de ${sizeText(p.step, p.size_format ?? 'kg')} en ${sizeText(p.step, p.size_format ?? 'kg')}` : 'A granel')
  } else {
    if (p.pack_price !== null) parts.push(`${p.approx_size ? '≈ ' : ''}${euro(p.pack_price)}`)
    parts.push(formatText(p))
  }
  const ref = referenceText(p)
  if (ref) parts.push(ref)
  return parts.join(' · ')
}

/** «2 nov» para «precio de referencia del 2 nov». */
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '')
}
