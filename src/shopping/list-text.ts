// Lista de la compra en texto plano, para copiarla y llevarla a la tienda.
// Solo lo pendiente (lo mismo que se mandaría a Mercadona), por secciones del súper.
import { SECTIONS, type Section } from '../lib/recipes'

export type TextItem = { name: string; section: Section; status: 'pending' | 'cart' | 'bought'; productName?: string | null }

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function listAsText(items: TextItem[], date: Date): string {
  const pending = items.filter((i) => i.status === 'pending')
  if (pending.length === 0) return ''
  const day = date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })
  const lines = [`Compra · ${day}`]
  for (const section of SECTIONS) {
    const rows = pending
      .filter((i) => i.section === section)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    if (rows.length === 0) continue
    lines.push('', section.toUpperCase())
    for (const r of rows) {
      const detail = r.productName && !same(r.productName, r.name) ? ` (${r.productName})` : ''
      lines.push(`- ${r.name}${detail}`)
    }
  }
  return lines.join('\n')
}
