#!/usr/bin/env node
// Diagnóstico de solo lectura del carrito de Mercadona.
// Uso: npm run mercadona:cart [-- --limit 20]
import {
  AccessDeniedError,
  ConfigurationError,
  MercadonaError,
  RateLimitedError,
  SessionExpiredError,
  readCart,
} from './client.mjs'

function argLimit(argv) {
  const index = argv.indexOf('--limit')
  const raw = index >= 0 ? argv[index + 1] : argv.find((a) => a.startsWith('--limit='))?.split('=')[1]
  if (raw === undefined) return 20
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 50) {
    throw new ConfigurationError('--limit debe ser un entero entre 1 y 50.')
  }
  return n
}

function quantityText(line) {
  if (line.quantity === null) return `cantidad no numérica (${JSON.stringify(line.quantityRaw)})`
  return `cantidad ${line.quantity} · unidad sin verificar`
}

async function main() {
  const limit = argLimit(process.argv.slice(2))
  const result = await readCart({ limit })
  console.log('Sesión de Mercadona: válida')
  console.log(`Carrito: ${result.productsCount} producto(s); mostrando ${result.shown}${result.truncated ? ' (limitado)' : ''}`)
  console.log('')
  for (const line of result.lines) {
    console.log(`- ${line.name}`)
    console.log(`  id: ${line.productId ?? '(sin id)'} · ${quantityText(line)}`)
  }
  if (result.lines.length === 0) console.log('(El carrito está vacío o no tiene líneas legibles).')
  console.log('')
  console.log(
    result.totalIsAvailable
      ? `Total de la respuesta: ${result.total} (moneda sin verificar)`
      : 'Total: no disponible o no reconocido en la respuesta.',
  )
  console.log('Solo lectura: no se ha modificado el carrito ni se ha creado ningún pedido.')
}

main().catch((error) => {
  const known = error instanceof MercadonaError
  const code = error instanceof ConfigurationError
    ? 2
    : error instanceof SessionExpiredError
      ? 3
      : error instanceof AccessDeniedError
        ? 4
        : error instanceof RateLimitedError
          ? 5
          : 6
  console.error(`[${known ? error.code : 'UNEXPECTED'}] ${error instanceof Error ? error.message : String(error)}`)
  if (error instanceof ConfigurationError) {
    console.error('Configura la sesión siguiendo docs/integracion-carrito-mercadona.md. No pegues el token en el chat.')
  } else if (error instanceof SessionExpiredError) {
    console.error('Vuelve a obtener el refresh token en la web oficial y actualiza scripts/mercadona/.session.json.')
  }
  process.exitCode = code
})
