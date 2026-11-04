import { describe, expect, it } from 'vitest'
import { searchWords } from './products'

describe('searchWords', () => {
  it('quita tildes y pasa a singular', () => {
    expect(searchWords('Patatas')).toEqual(['patata'])
    expect(searchWords('Macarrones')).toEqual(['macarron'])
    expect(searchWords('Champiñones')).toEqual(['champinon'])
    expect(searchWords('Tomates cherry')).toEqual(['tomate', 'cherry'])
    expect(searchWords('Huevos')).toEqual(['huevo'])
    expect(searchWords('Gas')).toEqual(['gas'])
  })

  it('ignora signos que romperían la búsqueda y palabras de una letra', () => {
    expect(searchWords('Pavo 92% (lonchas)')).toEqual(['pavo', '92', 'loncha'])
    expect(searchWords('a, y')).toEqual([])
  })

  it('quita preposiciones y conserva la característica final', () => {
    expect(searchWords('Filete de ternera')).toEqual(['filete', 'ternera'])
    expect(searchWords('Queso gouda en lonchas')).toEqual(['queso', 'gouda', 'loncha'])
    expect(searchWords('Pan de molde de centeno')).toEqual(['pan', 'molde', 'centeno'])
  })
})
