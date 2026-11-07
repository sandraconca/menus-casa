import { describe, expect, it } from 'vitest'
import { textKey } from './purchaseList'

describe('textKey de Próxima compra', () => {
  it('normaliza mayúsculas, tildes y espacios para detectar el mismo texto', () => {
    expect(textKey('  Café   molido ')).toBe(textKey('cafe molido'))
  })

  it('no fusiona alimentos distintos por parecido', () => {
    expect(textKey('tomate')).not.toBe(textKey('tomates'))
    expect(textKey('pan')).not.toBe(textKey('pan de molde'))
  })
})
