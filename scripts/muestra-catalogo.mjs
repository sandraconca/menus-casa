// Paso C1: muestra de ~20 productos reales de Mercadona para ingredientes de datos/recetas.csv.
// Lee solo las fichas elegidas de la copia de datania (no el catálogo entero) y escribe
// datos/muestra-catalogo.json. No inventa nada: si un dato falta, queda null o «desconocido».
//
//   node scripts/muestra-catalogo.mjs              → genera la muestra
//   node scripts/muestra-catalogo.mjs --comparar   → además consulta la ficha en tienda.mercadona.es
//                                                    (una petición por producto, con pausa)
import { writeFile } from 'node:fs/promises'

// Revisión fija de la copia (subida del 2 de noviembre de 2026), para que la muestra sea reproducible.
const REVISION = 'a4300ad31298aee5075b493d22e4e9fdc0eec8d3'
const SOURCE_DATE = '2026-11-02'
const BASE = `https://huggingface.co/datasets/datania/mercadona-catalog/resolve/${REVISION}`
const LIVE = 'https://tienda.mercadona.es/api/products'
const OUT = new URL('../datos/muestra-catalogo.json', import.meta.url)

// Ingrediente de la receta (nombre y unidad tal cual en datos/recetas.csv) → producto candidato.
// Elegidos a mano entre los candidatos de cada categoría; el motivo va en «why».
const SELECTION = [
  { ingredient: 'Macarrones', unit: 'g', id: '6250', why: 'Pasta seca por peso: el caso fácil.' },
  { ingredient: 'Arroz basmati', unit: 'g', id: '5002', why: 'Arroz seco por peso.' },
  { ingredient: 'Huevos', unit: 'ud', id: '31504', why: 'Se vende por unidades (docena).' },
  { ingredient: 'Cebolla', unit: 'ud', id: '69089', why: 'La receta pide piezas y la tienda vende mallas por kilo.' },
  { ingredient: 'Pimiento rojo', unit: 'ud', id: '69310', why: 'Verdura por pieza con peso aproximado.' },
  { ingredient: 'Aguacate', unit: 'ud', id: '3830', why: 'Fruta por pieza con peso aproximado.' },
  { ingredient: 'Tomate cherry', unit: 'g', id: '69990', why: 'Bandeja de peso fijo.' },
  { ingredient: 'Patatas', unit: 'g', id: '69166', why: 'Malla grande: sobra mucho para una semana.' },
  { ingredient: 'Albóndigas de cerdo', unit: 'ud', id: '2871', why: 'La receta cuenta albóndigas; la bandeja dice cuántas trae.' },
  { ingredient: 'Pechuga de pollo', unit: 'g', id: '2787', why: 'Carne de peso variable: el precio del envase es aproximado.' },
  { ingredient: 'Carne picada mixta', unit: 'g', id: '2869', why: 'Bandeja de peso fijo.' },
  { ingredient: 'Salmón fresco', unit: 'g', id: '87204', why: 'Pescado de peso variable.' },
  { ingredient: 'Atún al natural', unit: 'g', id: '18018', why: 'Multipack de latas con peso escurrido.' },
  { ingredient: 'Garbanzo cocido', unit: 'g', id: '26029', why: 'Tarro con peso escurrido.' },
  { ingredient: 'Tomate triturado', unit: 'g', id: '16043', why: 'Conserva de peso fijo.' },
  { ingredient: 'Queso feta', unit: 'g', id: '51197', why: 'Queso en salmuera con peso escurrido.' },
  { ingredient: 'Nata líquida para cocinar', unit: 'ml', id: '10199', why: 'Líquido en pack de 3 briks.' },
  { ingredient: 'Caldo de verduras', unit: 'ml', id: '18480', why: 'Líquido en brik de litro.' },
  { ingredient: 'Edamame', unit: 'g', id: '70740', why: 'Congelado por peso.' },
  { ingredient: 'Arroz blanco congelado', unit: 'ud', id: '61302', why: 'Congelado: la receta cuenta bolsitas.' },
  { ingredient: 'Gambón crudo congelado', unit: 'g', id: '24147', why: 'Congelado a granel: se pide por peso.' },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const es = (n) => String(n).replace('.', ',')
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))

async function getJson(url, headers = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'user-agent': 'menu-para-dos-muestra/1.0', ...headers } })
    if (res.ok) return res.json()
    if (attempt >= 3 || res.status === 404) throw new Error(`${res.status} ${url}`)
    await sleep(1500 * attempt)
  }
}

/** Formato del envase interpretado; lo que no viene, null. */
function format(p) {
  const pi = p.price_instructions ?? {}
  const bulk = pi.selling_method === 1
  return {
    packaging: p.packaging ?? null,
    sellingMethod: bulk ? 'granel' : pi.selling_method === 0 ? 'envase' : 'desconocido',
    size: num(pi.unit_size),
    sizeFormat: pi.size_format ?? null,
    approxSize: Boolean(pi.approx_size),
    variableWeight: Boolean(p.is_variable_weight),
    isPack: Boolean(pi.is_pack),
    packSize: num(pi.pack_size),
    totalUnits: num(pi.total_units),
    drainedWeight: num(pi.drained_weight),
    // Granel: mínimo y paso al pedir (en la unidad de size_format).
    minAmount: bulk ? num(pi.min_bunch_amount) : null,
    step: bulk ? num(pi.increment_bunch_amount) : null,
  }
}

/** Cantidad aprovechable de un envase, en g, ml o ud, y de dónde sale. */
function usable(f) {
  if (f.sellingMethod === 'granel') return { quantity: null, unit: null, basis: 'a granel: se pide el peso' }
  if (f.drainedWeight) return { quantity: Math.round(f.drainedWeight * 1000), unit: 'g', basis: 'peso escurrido' }
  if (f.size === null) return { quantity: null, unit: null, basis: 'desconocido' }
  const basis = f.approxSize ? 'peso aproximado' : 'contenido'
  if (f.sizeFormat === 'kg') return { quantity: Math.round(f.size * 1000), unit: 'g', basis }
  if (f.sizeFormat === 'l') return { quantity: Math.round(f.size * 1000), unit: 'ml', basis }
  if (f.sizeFormat === 'ud') return { quantity: f.size, unit: 'ud', basis }
  return { quantity: null, unit: null, basis: `desconocido (formato «${f.sizeFormat}»)` }
}

/** ¿Se puede pasar de la cantidad de la receta a envases sin que nadie lo mire? */
function conversion(recipeUnit, f, use) {
  if (f.sellingMethod === 'granel')
    return { mode: 'aproximada', reason: `Se pide por peso (mínimo ${es(f.minAmount)} ${f.sizeFormat}, de ${es(f.step)} en ${es(f.step)}); el peso servido varía.` }
  if (use.quantity === null) return { mode: 'revisar', reason: 'La ficha no dice cuánto trae el envase.' }
  if (recipeUnit === 'ud' && use.unit !== 'ud') {
    if (f.totalUnits) return { mode: 'automática', reason: `La ficha dice que trae ${f.totalUnits} unidades.` }
    if (f.approxSize && /pieza/i.test(f.packaging ?? '')) return { mode: 'aproximada', reason: '1 pieza = 1 unidad de la receta; el peso y el precio son aproximados.' }
    return { mode: 'revisar', reason: `La receta cuenta unidades y el envase va por ${use.unit}: falta saber cuánto pesa una pieza.` }
  }
  if (recipeUnit !== use.unit) return { mode: 'revisar', reason: `La receta va en ${recipeUnit} y el envase en ${use.unit}.` }
  if (f.approxSize || f.variableWeight) return { mode: 'aproximada', reason: 'Peso variable: el contenido y el precio del envase son aproximados.' }
  if (use.basis === 'peso escurrido') return { mode: 'automática', reason: 'Se cuenta el peso escurrido, no el neto.' }
  return { mode: 'automática', reason: 'Misma unidad que la receta y contenido fijo.' }
}

function price(p, f) {
  const pi = p.price_instructions ?? {}
  return {
    // A granel, unit_price no es el precio de nada que se compre (en la muestra sale 1282,05): se ignora.
    packPrice: f.sellingMethod === 'granel' ? null : num(pi.unit_price),
    packPriceApprox: f.approxSize || f.variableWeight,
    referencePrice: num(pi.reference_price),
    referenceFormat: pi.reference_format ?? null,
    bulkPrice: num(pi.bulk_price),
    previousPackPrice: num(pi.previous_unit_price),
    currency: 'EUR',
  }
}

function photos(p) {
  const list = Array.isArray(p.photos) ? p.photos : []
  const main = list.find((x) => x.perspective === 1) ?? list[0]
  return {
    thumbnail: main?.thumbnail ?? p.thumbnail ?? null,
    regular: main?.regular ?? null,
    zoom: main?.zoom ?? null,
    count: list.length,
  }
}

async function live(id) {
  try {
    const p = await getJson(`${LIVE}/${id}/?lang=es`)
    const f = format(p)
    return { checkedAt: new Date().toISOString(), ok: true, published: p.published ?? null, price: price(p, f), name: p.display_name }
  } catch (e) {
    return { checkedAt: new Date().toISOString(), ok: false, error: String(e.message ?? e) }
  }
}

const compare = process.argv.includes('--comparar')
const items = []
for (const s of SELECTION) {
  let p
  try {
    p = await getJson(`${BASE}/products/${s.id}.json`)
  } catch (e) {
    console.error(`✗ ${s.ingredient} (${s.id}): ${e.message}`)
    items.push({ ingredient: s.ingredient, recipeUnit: s.unit, productId: s.id, error: String(e.message) })
    continue
  }
  const f = format(p)
  const use = usable(f)
  const cats = (p.categories ?? []).map((c) => c.name)
  const item = {
    ingredient: s.ingredient,
    recipeUnit: s.unit,
    why: s.why,
    product: {
      id: String(p.id),
      name: p.display_name ?? null,
      brand: p.brand ?? null,
      category: cats.join(' › ') || null,
      shareUrl: p.share_url ?? null,
      format: f,
      usable: use,
      price: price(p, f),
      availability: {
        // published = está en la copia; no quiere decir que haya en tienda hoy ni en tu almacén.
        published: p.published ?? null,
        unavailableFrom: p.unavailable_from ?? null,
        unavailableWeekdays: p.unavailable_weekdays ?? [],
        status: p.status ?? null,
      },
      photos: photos(p),
    },
    conversion: conversion(s.unit, f, use),
    source: { dataset: 'datania/mercadona-catalog', revision: REVISION, date: SOURCE_DATE, warehouse: 'desconocido' },
  }
  if (compare) {
    item.live = await live(s.id)
    await sleep(1500)
  }
  items.push(item)
  console.log(`✓ ${s.ingredient} → ${item.product.name} · ${item.conversion.mode}`)
  await sleep(300)
}

await writeFile(
  OUT,
  JSON.stringify({ generatedAt: new Date().toISOString(), source: { dataset: 'datania/mercadona-catalog', revision: REVISION, date: SOURCE_DATE }, items }, null, 2) + '\n',
)
console.log(`\n${items.filter((i) => !i.error).length}/${items.length} productos → datos/muestra-catalogo.json`)
