#!/usr/bin/env node
// Vista previa y aplicación de una cantidad final para UN producto.
// Por defecto solo muestra la propuesta. Para escribir hacen falta --apply y la huella exacta.
import { readCartState } from './client.mjs'
import {
  AmbiguousWriteError,
  CartConflictError,
  CartWriteError,
  CartValidationError,
  buildPlan,
  getPublicProduct,
  putCart,
  verifyApplied,
} from './write-cart.mjs'

function readArg(argv, name) {
  const prefix = `--${name}=`
  const inline = argv.find((a) => a.startsWith(prefix))
  if (inline) return inline.slice(prefix.length)
  const index = argv.indexOf(`--${name}`)
  return index >= 0 ? argv[index + 1] : undefined
}

const unitText = (quantity) => (quantity === 1 ? 'unidad de venta' : 'unidades de venta')

function printPlan(plan, state, { applying = false } = {}) {
  console.log(`Cuenta/carrito: ${plan.accountRef} / ${plan.cartId}`)
  console.log(`Versión: ${plan.version}`)
  console.log(`Producto: ${plan.productName} (id ${plan.productId})`)
  console.log(`Cantidad actual: ${plan.currentQuantity} ${unitText(plan.currentQuantity)}`)
  console.log(`Cantidad final: ${plan.finalQuantity} ${unitText(plan.finalQuantity)}`)
  console.log(`Líneas: ${plan.lineCountBefore} → ${plan.lineCountAfter}`)
  console.log(`Cambio: ${plan.changed ? `${plan.currentQuantity === 0 ? 'añadir' : 'pasar de ' + plan.currentQuantity + ' a ' + plan.finalQuantity}` : 'ya está aplicado'}`)
  console.log(`Huella de esta propuesta: ${plan.fingerprint}`)
  console.log('')
  console.log('Cuerpo exacto que se enviaría:')
  console.log(JSON.stringify(plan.body, null, 2))
  if (applying) {
    console.log('')
    console.log('ATENCIÓN: modo --apply. El cuerpo anterior se enviará a Mercadona si la relectura coincide.')
  }
  if (!state) return
}

function printUsage() {
  console.error('Uso: npm run mercadona:set -- --product-id <id> --quantity <entero> [--apply --confirm <huella>]')
  console.error('Sin --apply solo se lee el carrito y se muestra la propuesta; no se escribe nada.')
}

async function readWithProduct(productId) {
  const state = await readCartState({})
  let product = null
  const target = state.cart.lines?.find((line) => String(line.product?.id ?? line.product_id) === String(productId))
  if (!target) product = await getPublicProduct(productId)
  return { state, product }
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    printUsage()
    return
  }
  const productId = readArg(argv, 'product-id')
  const quantityRaw = readArg(argv, 'quantity')
  const apply = argv.includes('--apply')
  const confirm = readArg(argv, 'confirm')
  if (!productId || quantityRaw === undefined) {
    printUsage()
    process.exitCode = 2
    return
  }
  const finalQuantity = Number(quantityRaw)
  if (!Number.isInteger(finalQuantity) || finalQuantity <= 0) {
    console.error('La cantidad final debe ser un entero positivo de unidades de venta.')
    process.exitCode = 2
    return
  }

  const { state, product } = await readWithProduct(productId)
  const plan = buildPlan({
    cart: state.cart,
    customerId: state.customerId,
    productId,
    finalQuantity,
    product,
  })
  printPlan(plan, state, { applying: apply })

  if (!apply) {
    console.log('')
    console.log('Vista previa: no se ha escrito nada.')
    console.log(`Para aplicar exactamente esta propuesta: npm run mercadona:set -- --product-id ${productId} --quantity ${finalQuantity} --apply --confirm ${plan.fingerprint}`)
    return
  }

  if (!confirm) {
    console.error('Falta --confirm con la huella de la vista previa. No se escribe nada.')
    process.exitCode = 8
    return
  }
  if (confirm !== plan.fingerprint) {
    console.error('La huella no coincide con el carrito/plan actual. No se escribe nada; revisa la nueva propuesta.')
    process.exitCode = 8
    return
  }
  if (!plan.changed) {
    console.log('La cantidad final ya está aplicada; no se envía ningún PUT.')
    return
  }

  // Segunda lectura inmediatamente antes de escribir: vincula la escritura al carrito y versión
  // que se aprobaron, no a una lectura antigua.
  const fresh = await readCartState({})
  const freshPlan = buildPlan({
    cart: fresh.cart,
    customerId: fresh.customerId,
    productId,
    finalQuantity,
    product,
  })
  if (freshPlan.fingerprint !== confirm) {
    console.error('El carrito cambió desde la vista previa. No se aplica el cuerpo aprobado; esta es la propuesta nueva:')
    printPlan(freshPlan, fresh)
    process.exitCode = 8
    return
  }
  if (!freshPlan.changed) {
    console.log('La cantidad final ya está aplicada; no se envía ningún PUT.')
    return
  }

  try {
    await putCart({ state: fresh, body: freshPlan.body })
  } catch (error) {
    if (error instanceof CartConflictError) {
      console.error('Conflicto de versión. No se reintenta. Estado actual:')
      const current = await readCartState({})
      const currentPlan = buildPlan({
        cart: current.cart,
        customerId: current.customerId,
        productId,
        finalQuantity,
        product,
      })
      printPlan(currentPlan, current)
      process.exitCode = 7
      return
    }
    if (error instanceof CartWriteError && ['SESSION_EXPIRED', 'ACCESS_DENIED', 'RATE_LIMITED'].includes(error.code)) {
      throw error
    }
    if (error instanceof CartWriteError && error.code === 'WRITE_VALIDATION') {
      console.error('Mercadona rechazó la escritura por validación, no por conflicto. No se reintenta.')
      console.error(JSON.stringify(error.details ?? {}))
      process.exitCode = 6
      return
    }
    // Error de red/timeout/5xx: puede haberse aplicado. No repetir. Verificar por lectura.
    const after = await readCartState({})
    const status = verifyApplied(freshPlan.body, after.cart)
    if (status === 'applied') {
      console.log('La escritura no devolvió confirmación, pero la lectura posterior muestra el cambio aplicado. No se reintenta.')
      return
    }
    console.error(`Resultado ambiguo: ${error.message}`)
    console.error(`Verificación posterior: ${status}. No se repite la escritura.`)
    const currentPlan = buildPlan({
      cart: after.cart,
      customerId: after.customerId,
      productId,
      finalQuantity,
      product,
    })
    printPlan(currentPlan, after)
    process.exitCode = 6
    return
  }

  const after = await readCartState({})
  const status = verifyApplied(freshPlan.body, after.cart)
  if (status === 'applied') {
    console.log('Cambio aplicado y verificado mediante una lectura posterior.')
    return
  }
  console.error(`La escritura terminó, pero la verificación posterior es: ${status}. No se hace rollback automático.`)
  const currentPlan = buildPlan({
    cart: after.cart,
    customerId: after.customerId,
    productId,
    finalQuantity,
    product,
  })
  printPlan(currentPlan, after)
  process.exitCode = 6
}

main().catch((error) => {
  const known = error instanceof CartWriteError
  console.error(`[${known ? error.code : 'UNEXPECTED'}] ${error instanceof Error ? error.message : String(error)}`)
  if (error instanceof CartValidationError) console.error('No se ha escrito nada.')
  process.exitCode = error instanceof CartValidationError ? 2 : 6
})
