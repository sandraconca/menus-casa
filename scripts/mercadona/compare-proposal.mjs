#!/usr/bin/env node
// Compara un snapshot local de Gordi's con el carrito actual de Mercadona.
// Solo lee; no escribe en el carrito. El snapshot contiene datos privados de la compra.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { adaptProduct, buildMercadonaProposal, equivalenceKey, purchaseKey } from './.build/proposal-entry.js'
import { getCurrentProduct, readCartState } from './client.mjs'

function arg(argv, name) {
  const prefix = `--${name}=`
  const inline = argv.find((a) => a.startsWith(prefix))
  if (inline) return inline.slice(prefix.length)
  const i = argv.indexOf(`--${name}`)
  return i >= 0 ? argv[i + 1] : undefined
}

function weekLabel(iso) {
  const start = new Date(`${iso}T12:00:00`)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' })
  return `${fmt.format(start)} – ${fmt.format(end)} de ${end.getFullYear()}`
}

function numberOrNull(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function productFromCart(line, current) {
  const p = line.product ?? {}
  return {
    id: String(p.id),
    name: current?.name ?? p.display_name ?? p.name ?? String(p.id),
    packaging: current?.packaging ?? p.packaging ?? null,
    size: current?.size ?? null,
    sizeFormat: current?.size_format ?? null,
    price: numberOrNull(p.price_instructions?.unit_price) ?? current?.pack_price ?? null,
    published: current?.published ?? p.published !== false,
  }
}

function cartFromApi(cart, currentProducts) {
  return {
    id: String(cart.id),
    version: Number(cart.version),
    summary: { total: numberOrNull(cart.summary?.total) },
    lines: (cart.lines ?? []).map((line) => {
      const product = productFromCart(line, currentProducts.get(String(line.product?.id)))
      return {
        product,
        quantity: Number(line.quantity),
        sources: Array.isArray(line.sources) ? line.sources : [],
        format: currentProducts.get(product.id)?.format,
      }
    }),
  }
}

function printSection(title, items, formatter) {
  console.log(`\n${title}`)
  if (items.length === 0) {
    console.log('  (ninguno)')
    return
  }
  for (const item of items) console.log(`  - ${formatter(item)}`)
}

async function main() {
  const file = arg(process.argv.slice(2), 'file') ?? 'scripts/mercadona/.snapshot.json'
  const path = resolve(file)
  let snapshot
  try {
    snapshot = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    console.error(`No se pudo leer el snapshot ${path}: ${error.message}`)
    process.exitCode = 2
    return
  }
  if (!snapshot || snapshot.schemaVersion !== 1 || !snapshot.weekStart || !snapshot.listId) {
    console.error('El archivo no es un snapshot de compra válido (schemaVersion 1).')
    process.exitCode = 2
    return
  }
  return run(snapshot)
}

async function run(snapshot) {
  const state = await readCartState({})
  const products = new Map(snapshot.products)
  const currentProducts = new Map()
  const ids = new Set([
    ...(snapshot.decisions ?? []).map(([, decision]) => decision.product_id).filter(Boolean),
    ...(snapshot.extras ?? []).map((extra) => extra.product_id).filter(Boolean),
    ...(snapshot.manual ?? []).map(([id]) => id),
  ])
  for (const id of ids) {
    const imported = products.get(String(id))
    const raw = await getCurrentProduct({
      accessToken: state.accessToken,
      productId: String(id),
      deviceId: state.deviceId,
    })
    if (!raw) continue
    const adapted = adaptProduct(raw, {
      context: imported?.context ?? snapshot.context,
      categoryId: imported?.category_id ?? 0,
      category: imported?.category ?? '',
      priceDate: new Date().toISOString().slice(0, 10),
    })
    if (adapted.ok) currentProducts.set(String(id), adapted.product)
  }

  const decisions = new Map(snapshot.decisions ?? [])
  const manual = new Map(
    (snapshot.manual ?? []).map(([id, value]) => [purchaseKey(snapshot.listId, snapshot.context, id), value]),
  )
  const equivalences = new Map(
    (snapshot.equivalences ?? []).map((e) => [equivalenceKey(e.context, e.productId), e]),
  )
  const extras = []
  const pendingExtras = []
  const boughtExtraIds = new Set()
  for (const e of snapshot.extras ?? []) {
    if (!e.product_id || !(e.buy_qty > 0) || !e.buy_unit || !e.buy_format || !products.get(e.product_id)) {
      pendingExtras.push({ name: e.name, reason: 'extra manual sin producto de Mercadona asociado' })
      continue
    }
    const covered = e.bought && e.bought_qty !== null ? e.bought_qty : 0
    const remaining = Math.max(0, e.buy_qty - covered)
    if (remaining <= 0) {
      boughtExtraIds.add(e.id)
      continue
    }
    extras.push({
      id: e.id,
      name: e.name,
      section: e.section,
      product: products.get(e.product_id),
      qty: remaining,
      unit: e.buy_unit,
      format: e.buy_format,
    })
  }

  const proposal = buildMercadonaProposal({
    weekStart: snapshot.weekStart,
    listId: snapshot.listId,
    customerId: state.customerId,
    context: snapshot.context,
    cart: cartFromApi(state.cart, currentProducts),
    needs: snapshot.needs ?? [],
    decisions,
    products,
    currentProducts,
    manual,
    equivalences,
    extras,
    boughtExtraIds,
    pendingExtras,
  })

  console.log(`Semana de Gordi's: ${weekLabel(snapshot.weekStart)} (${snapshot.weekStart} → ${snapshot.listId})`)
  console.log(`Carrito: versión ${proposal.version} · cuenta ${proposal.accountRef}`)
  console.log(`Resumen: ${proposal.counts.add} añadir · ${proposal.counts.increase} aumentar · ${proposal.counts.covered} cubiertos · ${proposal.counts.pending} pendientes`)
  printSection('SE AÑADIRÍA', proposal.items.filter((i) => i.state === 'add'), (i) => `${i.name} · ${i.format} · Gordi's ${i.requiredQty} · Mercadona 0 → ${i.finalQty} · ${i.priceTo === null ? 'precio actual desconocido' : `${i.priceTo} €/unidad`}`)
  printSection('SE AUMENTARÍA', proposal.items.filter((i) => i.state === 'increase'), (i) => `${i.name} · Gordi's ${i.requiredQty} · Mercadona ${i.cartQty} → ${i.finalQty} · ${i.priceTo === null ? 'precio actual desconocido' : `${i.priceTo} €/unidad`}`)
  printSection('YA CUBIERTO EN MERCADONA', proposal.items.filter((i) => i.state === 'covered'), (i) => `${i.name} · Gordi's ${i.requiredQty} · Mercadona ${i.cartQty} (se conserva)`)
  printSection('YA COMPRADO EN GORDI\'S (no se envía)', proposal.bought, (b) => `${b.name} · ${b.quantity}`)
  printSection('PENDIENTE DE RESOLVER', proposal.pending, (p) => `${p.name}: ${p.reason} (${p.pending})`)
  printSection('SE CONSERVA DEL CARRITO', proposal.foreignLines, (f) => `${f.name} × ${f.quantity}`)
  if (proposal.priceChanges.length) {
    printSection('CAMBIOS DE PRECIO', proposal.priceChanges, (p) => `${p.name}: ${p.from} € → ${p.to} €`)
  }
  console.log(`\nTotal actual: ${proposal.totalCurrent === null ? 'desconocido' : `${proposal.totalCurrent} €`}`)
  console.log(`Total propuesto: ${proposal.totalProposed === null ? 'incompleto' : `${proposal.totalProposed} €`}`)
  console.log(`Propuesta parcial: ${proposal.partial ? 'sí' : 'no'}`)
  console.log(`Huella: ${proposal.fingerprint}`)
  console.log('Solo lectura: no se ha modificado el carrito ni se ha creado ningún pedido.')
}

main().catch((error) => {
  console.error(`[${error.code ?? 'ERROR'}] ${error.message}`)
  process.exitCode = 6
})
