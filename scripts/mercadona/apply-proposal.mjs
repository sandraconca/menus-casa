#!/usr/bin/env node
// Aplica una propuesta de snapshot: solo añade/aumenta las líneas ya validadas y conserva
// TODO el carrito existente. Sin --apply solo muestra el cambio. No reduce ni elimina líneas.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { adaptProduct, buildMercadonaProposal, equivalenceKey, purchaseKey } from './.build/proposal-entry.js'
import { getCurrentProduct, readCartState } from './client.mjs'
import {
  AmbiguousWriteError,
  CartConflictError,
  CartWriteError,
  CartValidationError,
  putCart,
  verifyApplied,
} from './write-cart.mjs'

function arg(argv, name) {
  const prefix = `--${name}=`
  const inline = argv.find((a) => a.startsWith(prefix))
  if (inline) return inline.slice(prefix.length)
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : undefined
}

function loadSnapshot(file) {
  const path = resolve(file)
  const snapshot = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  if (!snapshot || snapshot.schemaVersion !== 1 || !snapshot.weekStart || !snapshot.listId) {
    throw new CartValidationError('El archivo no es un snapshot de compra válido.')
  }
  return snapshot
}

async function proposalFor(snapshot) {
  const state = await readCartState({})
  const products = new Map(snapshot.products ?? [])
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
    cart: {
      id: String(state.cart.id),
      version: Number(state.cart.version),
      summary: { total: state.cart.summary?.total ?? null },
      lines: (state.cart.lines ?? []).map((line) => {
        const id = String(line.product?.id)
        const current = currentProducts.get(id)
        return {
          product: {
            id,
            name: current?.name ?? line.product?.display_name ?? id,
            price: Number(line.product?.price_instructions?.unit_price ?? current?.pack_price ?? null),
            packaging: current?.packaging ?? line.product?.packaging ?? null,
            published: current?.published ?? line.product?.published !== false,
          },
          quantity: Number(line.quantity),
          sources: Array.isArray(line.sources) ? line.sources : [],
        }
      }),
    },
    needs: snapshot.needs ?? [],
    decisions: new Map(snapshot.decisions ?? []),
    products,
    currentProducts,
    manual: new Map((snapshot.manual ?? []).map(([id, value]) => [purchaseKey(snapshot.listId, snapshot.context, id), value])),
    equivalences: new Map(
      (snapshot.equivalences ?? []).map((e) => [equivalenceKey(e.context, e.productId), e]),
    ),
    extras,
    boughtExtraIds,
    pendingExtras,
  })
  return { state, proposal }
}

function bodyFromProposal(state, proposal) {
  const lines = (state.cart.lines ?? []).map((line) => ({
    product_id: String(line.product.id),
    quantity: Number(line.quantity),
    sources: Array.isArray(line.sources) ? [...line.sources] : [],
  }))
  for (const item of proposal.items) {
    if (item.state === 'add') {
      if (item.finalQty === null) continue
      lines.push({ product_id: item.productId, quantity: item.finalQty, sources: ['+CT'] })
    } else if (item.state === 'increase') {
      const existing = lines.find((line) => line.product_id === item.productId)
      if (existing && item.finalQty !== null) existing.quantity = item.finalQty
    }
  }
  return { version: Number(state.cart.version), lines }
}

function printChange(proposal, body) {
  console.log(`Propuesta: ${proposal.counts.add} añadir · ${proposal.counts.increase} aumentar · ${proposal.counts.covered} cubiertos · ${proposal.counts.pending} pendientes`)
  for (const item of proposal.items.filter((i) => i.state === 'add' || i.state === 'increase')) {
    console.log(`  ${item.state === 'add' ? '+' : '↑'} ${item.name} · ${item.state === 'add' ? `0 → ${item.finalQty}` : `${item.cartQty} → ${item.finalQty}`} · ${item.priceTo === null ? 'precio actual desconocido' : `${item.priceTo} €/unidad`}`)
  }
  console.log(`Cuerpo completo: ${body.lines.length} líneas, versión ${body.version}`)
  console.log(JSON.stringify(body, null, 2))
  console.log(`Huella: ${proposal.fingerprint}`)
}

function printUsage() {
  console.error('Uso: npm run mercadona:apply -- --file <snapshot> [--apply --confirm <huella>]')
}

async function run() {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    printUsage()
    return
  }
  const file = arg(argv, 'file')
  const apply = argv.includes('--apply')
  const confirm = arg(argv, 'confirm')
  if (!file) {
    printUsage()
    process.exitCode = 2
    return
  }
  const snapshot = loadSnapshot(file)
  const first = await proposalFor(snapshot)
  const firstBody = bodyFromProposal(first.state, first.proposal)
  console.log(`Gordi's: ${snapshot.weekStart} → ${snapshot.listId}`)
  printChange(first.proposal, firstBody)
  console.log('')
  if (!apply) {
    console.log('Vista previa: no se ha escrito nada.')
    console.log(`Para aplicar exactamente esta propuesta: npm run mercadona:apply -- --file "${file}" --apply --confirm ${first.proposal.fingerprint}`)
    return
  }
  if (!confirm || confirm !== first.proposal.fingerprint) {
    console.error('Falta la huella exacta de esta propuesta. No se escribe nada.')
    process.exitCode = 8
    return
  }
  if (first.proposal.counts.add + first.proposal.counts.increase === 0) {
    console.log('No hay altas ni aumentos validados; no se envía ningún PUT.')
    return
  }

  const fresh = await proposalFor(snapshot)
  const freshBody = bodyFromProposal(fresh.state, fresh.proposal)
  if (fresh.proposal.fingerprint !== confirm) {
    console.error('El carrito cambió desde la vista previa. No se aplica el cuerpo aprobado. Propuesta nueva:')
    printChange(fresh.proposal, freshBody)
    process.exitCode = 8
    return
  }

  console.log('Modo aplicación confirmado: se enviará un único PUT con el cuerpo completo.')
  try {
    await putCart({ state: fresh.state, body: freshBody })
  } catch (error) {
    if (error instanceof CartConflictError) {
      console.error('Conflicto de versión. No se reintenta.')
      process.exitCode = 7
      return
    }
    if (error instanceof CartWriteError && ['SESSION_EXPIRED', 'ACCESS_DENIED', 'RATE_LIMITED'].includes(error.code)) {
      throw error
    }
    if (error instanceof CartWriteError && error.code === 'WRITE_VALIDATION') {
      console.error('Mercadona rechazó la escritura por validación. No se reintenta.')
      console.error(JSON.stringify(error.details ?? {}))
      process.exitCode = 6
      return
    }
    // Error de red/timeout/5xx: puede haberse aplicado. No repetir; verificar.
    const after = await readCartState({})
    if (verifyApplied(freshBody, after.cart) === 'applied') {
      console.log('La escritura no devolvió confirmación, pero la lectura posterior muestra el cambio aplicado. No se reintenta.')
      return
    }
    if (error instanceof AmbiguousWriteError) {
      console.error('Resultado ambiguo. No se repite la escritura; revisa el carrito.')
      process.exitCode = 6
      return
    }
    throw error
  }

  const after = await readCartState({})
  if (verifyApplied(freshBody, after.cart) === 'applied') {
    console.log('Cambio aplicado y verificado mediante una lectura posterior.')
    return
  }
  console.error('La escritura terminó, pero la verificación posterior no coincide. No se hace rollback automático.')
  process.exitCode = 6
}

run().catch((error) => {
  console.error(`[${error.code ?? 'ERROR'}] ${error.message}`)
  process.exitCode = error instanceof CartValidationError ? 2 : 6
})
