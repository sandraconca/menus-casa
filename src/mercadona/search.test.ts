import { describe, expect, it } from 'vitest'
import type { CatalogProduct } from './adapter'
import { parseSearch, rankProducts, singularize } from './search'

const base: CatalogProduct = {
  context: 'datania',
  id: '1',
  name: 'Producto',
  brand: null,
  category_id: 1,
  category: 'Carne › Aves y pollo',
  packaging: null,
  selling_method: 'envase',
  size: null,
  size_format: null,
  approx_size: false,
  is_pack: false,
  pack_size: null,
  total_units: null,
  drained_weight: null,
  usable_qty: null,
  usable_unit: null,
  usable_basis: null,
  min_amount: null,
  step: null,
  pack_price: null,
  reference_price: null,
  reference_unit: null,
  bulk_price: null,
  published: true,
  unavailable_from: null,
  unavailable_weekdays: [],
  thumbnail_url: null,
  photo_url: null,
  share_url: null,
  search: '',
  price_date: '2026-11-02',
}

const p = (patch: Partial<CatalogProduct>): CatalogProduct => ({ ...base, ...patch, search: (patch.name ?? base.name).toLowerCase() })

const rank = (products: CatalogProduct[], term: string, section: string) => {
  const query = parseSearch(term, [], section)
  return rankProducts(products, query)
}

describe('parseSearch', () => {
  it('quita preposiciones y normaliza el singular sin recortar palabras', () => {
    expect(parseSearch('Filete de ternera').tokens).toEqual(['filete', 'ternera'])
    expect(parseSearch('Filete de ternera').terms).toContain('vacuno')
    expect(parseSearch('Alitas de pollo').tokens).toEqual(['alita', 'pollo'])
    expect(parseSearch('Alitas de pollo').terms).toContain('ala')
    expect(parseSearch('Queso gouda en lonchas').tokens).toEqual(['queso', 'gouda', 'loncha'])
    expect(parseSearch('Queso gouda en lonchas').features).toEqual(['loncha'])
    expect(parseSearch('Nueces').tokens).toEqual(['nuez'])
    expect(parseSearch('Pavo 92% (lonchas)').tokens).toEqual(['pavo', '92', 'loncha'])
  })

  it('no se queda con las cuatro primeras palabras: conserva la característica final', () => {
    expect(parseSearch('Pan de molde de centeno').required).toEqual(['pan', 'molde', 'centeno'])
  })

  it('singulariza sin convertir «alas» en «al»', () => {
    expect(singularize('alas')).toBe('ala')
    expect(singularize('alitas')).toBe('alita')
    expect(singularize('macarrones')).toBe('macarron')
    expect(singularize('filetes')).toBe('filete')
  })
})

describe('rankProducts', () => {
  it('prefiere alas frescas y deja las alitas asadas como alternativa', () => {
    const fresh = p({ id: 'ala', name: 'Alas de pollo', category: 'Carne › Aves y pollo' })
    const prepared = p({ id: 'asada', name: 'Alitas de pollo asadas Hacendado', category: 'Pizzas y platos preparados › Platos preparados calientes' })
    const r = rank([fresh, prepared], 'Alitas de pollo', 'Carne y pescado')
    expect(r.adequate.map((h) => h.product.id)).toEqual(['ala'])
    expect(r.alternatives.map((h) => h.product.id)).toContain('asada')
  })

  it('busca ternera como vacuno, pero no acepta carne picada como filete', () => {
    const filetes = p({ id: 'filete', name: 'Filetes de vacuno añojo para plancha', category: 'Carne › Vacuno' })
    const picada = p({ id: 'picada', name: 'Carne picada de vacuno', category: 'Carne › Hamburguesas y picadas' })
    const r = rank([filetes, picada], 'Filete de ternera', 'Carne y pescado')
    expect(r.adequate.map((h) => h.product.id)).toEqual(['filete'])
    expect(r.alternatives.map((h) => h.product.id)).toContain('picada')
  })

  it('encuentra calabaza troceada y no presenta una crema como equivalente', () => {
    const trozos = p({ id: 'trozos', name: 'Calabaza cacahuete cortada a trozos', category: 'Fruta y verdura › Verdura' })
    const crema = p({ id: 'crema', name: 'Crema de calabaza Hacendado', category: 'Conservas, caldos y cremas › Gazpacho y cremas' })
    const r = rank([trozos, crema], 'Calabaza troceada', 'Fruta y verdura')
    expect(r.adequate.map((h) => h.product.id)).toEqual(['trozos'])
    expect(r.adequate.map((h) => h.product.id)).not.toContain('crema')
    expect(r.alternatives.map((h) => h.product.id)).toContain('crema')
  })

  it('prioriza pescado fresco y no da por bueno el congelado', () => {
    const fresh = p({ id: 'fresco', name: 'Salmón a rodajas', category: 'Marisco y pescado › Pescado fresco' })
    const frozen = p({ id: 'congelado', name: 'Salmón congelado', category: 'Congelados › Pescado' })
    const r = rank([fresh, frozen], 'Salmón fresco', 'Carne y pescado')
    expect(r.adequate.map((h) => h.product.id)).toEqual(['fresco'])
    expect(r.adequate.map((h) => h.product.id)).not.toContain('congelado')
  })

  it('no convierte una masa no integral en coincidencia', () => {
    const normal = p({ id: 'masa', name: 'Masa fresca pizza Hacendado', category: 'Pizzas y platos preparados › Pizzas' })
    const r = rank([normal], 'Masa de pizza integral', 'Despensa')
    expect(r.adequate).toEqual([])
    expect(r.alternatives[0].reasons.join(' ')).toContain('integral')
  })

  it('no confunde queso gouda en pieza con lonchas', () => {
    const pieza = p({ id: 'pieza', name: 'Queso tierno gouda de vaca Hacendado', category: 'Charcutería y quesos › Queso curado, semicurado y tierno' })
    const lonchas = p({ id: 'lonchas', name: 'Queso lonchas tierno de vaca Hacendado', category: 'Charcutería y quesos › Queso lonchas, rallado y en porciones' })
    const r = rank([pieza, lonchas], 'Queso gouda en lonchas', 'Refrigerados')
    expect(r.adequate).toEqual([])
    expect(r.alternatives.map((h) => h.product.id)).toEqual(expect.arrayContaining(['pieza', 'lonchas']))
  })

  it('encuentra arroz congelado pero avisa de que no dice «blanco»', () => {
    const micro = p({ id: 'micro', name: 'Arroz para microondas Hacendado ultracongelado', category: 'Congelados › Arroz y pasta' })
    const seco = p({ id: 'seco', name: 'Arroz basmati aromático Hacendado', category: 'Arroz, legumbres y pasta › Arroz' })
    const mixto = p({ id: 'mixto', name: 'Arroz con verduras para microondas Hacendado ultracongelado', category: 'Congelados › Arroz y pasta' })
    const r = rank([micro, seco, mixto], 'Arroz blanco congelado', 'Congelados')
    expect(r.adequate).toEqual([])
    expect(r.alternatives.map((h) => h.product.id)).toEqual(expect.arrayContaining(['micro', 'seco', 'mixto']))
    expect(r.alternatives.find((h) => h.product.id === 'micro')?.reasons.join(' ')).toContain('blanco')
  })

  it('acepta el arreglo para puchero y no un cocido ya preparado', () => {
    const arreglo = p({ id: 'arreglo', name: 'Arreglo para puchero vacuno, cerdo y pollo', category: 'Carne › Arreglos', packaging: 'Bandeja' })
    const plato = p({ id: 'plato', name: 'Cocido madrileño Hacendado', category: 'Pizzas y platos preparados › Platos preparados calientes' })
    const r = rank([arreglo, plato], 'Preparado de cocido (bandeja)', 'Carne y pescado')
    expect(r.adequate.map((h) => h.product.id)).toEqual(['arreglo'])
    expect(r.alternatives.map((h) => h.product.id)).toContain('plato')
  })

  it('sin candidatos devuelve listas vacías', () => {
    const r = rank([], 'Gulas', 'Congelados')
    expect(r.adequate).toEqual([])
    expect(r.alternatives).toEqual([])
  })
})
