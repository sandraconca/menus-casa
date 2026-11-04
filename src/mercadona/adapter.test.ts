import { describe, expect, it } from 'vitest'
import { adaptProduct, collectProducts, invalidProductIds, photoUrl, referenceUnit, searchText, subcategories, type CatalogProduct } from './adapter'
import { offerText, shortDate } from './format'

const ctx = { context: 'datania', categoryId: 122, category: 'Conservas, caldos y cremas › Atún', priceDate: '2026-11-02' }
const THUMB = 'https://prod-mercadona.imgix.net/images/abc.jpg?fit=crop&h=300&w=300'

// Fichas reales de la muestra (datos/muestra-catalogo.json), reducidas a lo que usa el adaptador.
const raw = (id: string, name: string, packaging: string | null, pi: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id,
  display_name: name,
  packaging,
  published: true,
  thumbnail: THUMB,
  share_url: `https://tienda.mercadona.es/product/${id}/x`,
  price_instructions: { selling_method: 0, approx_size: false, is_pack: false, drained_weight: null, ...pi },
  ...extra,
})

const ok = (r: ReturnType<typeof adaptProduct>): CatalogProduct => {
  if (!r.ok) throw new Error(r.error)
  return r.product
}

describe('adaptProduct', () => {
  it('envase fijo: macarrón de 1 kg', () => {
    const p = ok(adaptProduct(raw('6250', 'Macarrón Hacendado', 'Paquete', { unit_price: '1.20', unit_size: 1, size_format: 'kg', reference_price: '1.200', reference_format: 'kg' }), ctx))
    expect(p).toMatchObject({ selling_method: 'envase', pack_price: 1.2, reference_price: 1.2, reference_unit: 'kg', usable_qty: 1000, usable_unit: 'g', usable_basis: 'contenido' })
    expect(offerText(p)).toBe('1,20 € · Paquete de 1 kg · 1,20 €/kg')
  })

  it('multipack con peso escurrido: atún 6 latas', () => {
    const p = ok(
      adaptProduct(raw('18018', 'Atún claro al natural Hacendado', null, { unit_price: '4.20', unit_size: 0.48, size_format: 'kg', is_pack: true, pack_size: 0.06, total_units: 6, drained_weight: 0.36, reference_price: '11.667', reference_format: 'kg' }), ctx),
    )
    expect(p).toMatchObject({ is_pack: true, total_units: 6, usable_qty: 360, usable_unit: 'g', usable_basis: 'escurrido' })
    expect(offerText(p)).toBe('4,20 € · Pack de 6 de 480 g · 11,67 €/kg')
  })

  it('a granel: el unit_price no es un precio y se ignora', () => {
    const p = ok(
      adaptProduct(raw('24147', 'Gambón congelado', 'Granel', { selling_method: 1, unit_price: '1282.05', unit_size: null, size_format: 'kg', approx_size: true, min_bunch_amount: 0.15, increment_bunch_amount: 0.15, bulk_price: '12.95', reference_price: '12.950', reference_format: 'kg' }), ctx),
    )
    expect(p).toMatchObject({ selling_method: 'granel', pack_price: null, usable_qty: null, min_amount: 0.15, step: 0.15, reference_price: 12.95 })
    expect(offerText(p)).toBe('A granel, de 150 g en 150 g · 12,95 €/kg')
  })

  it('peso variable: el precio del envase es aproximado', () => {
    const p = ok(adaptProduct(raw('2787', 'Filetes pechuga de pollo', 'Bandeja', { unit_price: '4.31', unit_size: 0.56, size_format: 'kg', approx_size: true, reference_price: '7.700', reference_format: 'kg' }), ctx))
    expect(p.usable_basis).toBe('aproximado')
    expect(offerText(p)).toBe('≈ 4,31 € · Bandeja de ≈ 560 g · 7,70 €/kg')
  })

  it('líquido y docena: €/l y €/docena', () => {
    const nata = ok(adaptProduct(raw('10161', 'Nata', 'Brik', { unit_price: '1.55', unit_size: 0.5, size_format: 'l', reference_price: '3.100', reference_format: 'L' }), ctx))
    expect(nata).toMatchObject({ usable_qty: 500, usable_unit: 'ml' })
    expect(offerText(nata)).toBe('1,55 € · Brik de 500 ml · 3,10 €/l')
    const huevos = ok(adaptProduct(raw('31504', 'Huevos grandes L', 'Paquete', { unit_price: '3.05', unit_size: 12, size_format: 'ud', reference_price: '3.050', reference_format: 'dc' }), ctx))
    expect(huevos).toMatchObject({ usable_qty: 12, usable_unit: 'ud', reference_unit: 'docena' })
    expect(referenceUnit('dz')).toBe('docena')
    const oregano = ok(adaptProduct(raw('5598', 'Orégano', 'Bote', { unit_price: '0.95', unit_size: 0.01, size_format: 'kg', reference_price: '9.500', reference_format: '100 g' }), ctx))
    expect(oregano).toMatchObject({ reference_price: 95, reference_unit: 'kg' })
  })

  it('ficha sin contenido: lo aprovechable queda sin saber, no se adivina', () => {
    const p = ok(adaptProduct(raw('24712', 'Langostino crudo', 'Caja', { unit_price: '5.95', unit_size: null, size_format: 'kg', reference_price: '9.917', reference_format: 'kg' }), ctx))
    expect(p).toMatchObject({ usable_qty: null, usable_unit: null, usable_basis: null, pack_price: 5.95 })
  })

  it('rechaza fichas sin nombre, sin precio o con método de venta desconocido', () => {
    expect(adaptProduct({ id: '1', price_instructions: {} }, ctx)).toMatchObject({ ok: false, error: 'sin nombre' })
    expect(adaptProduct(raw('2', 'X', null, { unit_price: null, reference_price: null }), ctx)).toMatchObject({ ok: false })
    expect(adaptProduct(raw('3', 'X', null, { selling_method: 7, unit_price: '1' }), ctx)).toMatchObject({ ok: false })
    expect(adaptProduct(null, ctx)).toMatchObject({ ok: false })
  })

  it('fotos: solo HTTPS del servidor de Mercadona; la de detalle a 600 px', () => {
    const p = ok(adaptProduct(raw('6250', 'Macarrón', 'Paquete', { unit_price: '1', unit_size: 1, size_format: 'kg' }), ctx))
    expect(p.thumbnail_url).toBe(THUMB)
    expect(p.photo_url).toContain('w=600')
    expect(photoUrl('http://prod-mercadona.imgix.net/images/a.jpg')).toBeNull()
    expect(photoUrl('https://otro.example/images/a.jpg')).toBeNull()
    expect(photoUrl('javascript:alert(1)')).toBeNull()
    const sinFoto = ok(adaptProduct(raw('9', 'Sin foto', null, { unit_price: '1' }, { thumbnail: 'https://malo.example/x.jpg' }), ctx))
    expect(sinFoto).toMatchObject({ thumbnail_url: null, photo_url: null })
  })

  it('texto de búsqueda: el nombre sin tildes', () => {
    const p = ok(adaptProduct(raw('1', 'Albóndigas  de cerdo', 'Bandeja', { unit_price: '4.55' }), ctx))
    expect(p.name).toBe('Albóndigas de cerdo')
    expect(p.search).toBe('albondigas de cerdo')
    expect(searchText('  Atún CLARO ')).toBe('atun claro')
  })
})

describe('collectProducts (importación todo o nada)', () => {
  const tree = { results: [{ id: 13, name: 'Arroz, legumbres y pasta', categories: [{ id: 118, name: 'Arroz' }, { id: 120, name: 'Pasta' }] }, { id: 26, name: 'Limpieza', categories: [{ id: 226, name: 'Detergente' }] }] }
  const subs = subcategories(tree)
  const file = (...products: unknown[]) => ({ categories: [{ name: 'x', products }] })
  const p = (id: string) => raw(id, `Producto ${id}`, 'Paquete', { unit_price: '1', unit_size: 1, size_format: 'kg' })
  const opts = { context: 'datania', priceDate: '2026-11-02' }

  it('solo coge las secciones de comida', () => {
    expect(subs.map((s) => s.id)).toEqual([118, 120])
  })

  it('junta y quita duplicados (un producto en dos categorías)', () => {
    const r = collectProducts(subs, new Map<number, unknown>([[118, file(p('1'), p('2'))], [120, file(p('2'), p('3'))]]), opts)
    expect(r.products.map((x) => x.id)).toEqual(['1', '2', '3'])
    expect(r.products[1].category).toBe('Arroz, legumbres y pasta › Arroz')
    expect(r.categoryIds).toEqual([118, 120])
  })

  it('importación interrumpida: si falta una categoría no se importa nada', () => {
    expect(() => collectProducts(subs, new Map<number, unknown>([[118, file(p('1'))]]), opts)).toThrow(/Faltan 1 categorías/)
    expect(() => collectProducts(subs, new Map<number, unknown>([[118, file(p('1'))], [120, new Error('503')]]), opts)).toThrow(/no se importa nada/)
  })

  it('si muchas fichas no se entienden, no se importa nada', () => {
    const files = new Map<number, unknown>([[118, file(p('1'), { id: 'x' })], [120, file({ id: 'y' })]])
    expect(() => collectProducts(subs, files, opts)).toThrow(/no se entienden/)
  })

  it('devuelve el id de las fichas rechazadas para no confundirlas con ausencias', () => {
    const sinPrecio = raw('2', 'Producto 2', 'Paquete', { unit_price: null, reference_price: null })
    const r = collectProducts(
      subs,
      new Map<number, unknown>([[118, file(p('1'), sinPrecio)], [120, file(p('3'))]]),
      { ...opts, maxInvalidShare: 1 },
    )
    expect(r.products.map((x) => x.id)).toEqual(['1', '3'])
    expect(r.invalid).toEqual([{ id: '2', error: 'sin ningún precio' }])
  })

  it('prepara ids de rechazadas sin nulos ni duplicados para la activación', () => {
    expect(invalidProductIds([{ id: '2' }, { id: null }, { id: '2' }])).toEqual(['2'])
    expect(invalidProductIds([])).toEqual([])
  })
})

it('shortDate', () => {
  expect(shortDate('2026-11-02')).toBe('2 nov')
})
