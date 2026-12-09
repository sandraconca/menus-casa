import { describe, expect, it } from 'vitest'
import { listAsText } from './list-text'

const date = new Date(2026, 11, 9)

describe('listAsText', () => {
  it('solo lo pendiente, por secciones y en orden alfabético', () => {
    const text = listAsText(
      [
        { name: 'Tomate', section: 'Fruta y verdura', status: 'pending' },
        { name: 'Salmón', section: 'Carne y pescado', status: 'pending', productName: 'Lomos de salmón' },
        { name: 'Aguacate', section: 'Fruta y verdura', status: 'pending', productName: 'aguacate' },
        { name: 'Pan', section: 'Despensa', status: 'cart' },
        { name: 'Leche', section: 'Refrigerados', status: 'bought' },
      ],
      date,
    )
    expect(text).toBe(
      ['Compra · 9 de diciembre', '', 'FRUTA Y VERDURA', '- Aguacate', '- Tomate', '', 'CARNE Y PESCADO', '- Salmón (Lomos de salmón)'].join('\n'),
    )
  })

  it('vacía si no queda nada pendiente', () => {
    expect(listAsText([{ name: 'Pan', section: 'Despensa', status: 'cart' }], date)).toBe('')
  })
})
