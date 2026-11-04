// Importa el catálogo de comida de Mercadona desde la copia de datania a Supabase (migración 0013).
//
//   node scripts/importar-catalogo.mjs --prueba            descarga y valida; no toca Supabase
//   node scripts/importar-catalogo.mjs --prueba --salida X  además guarda los productos en el archivo X
//   node scripts/importar-catalogo.mjs                      importa (necesita .env.importador)
//
// Todo o nada: primero se descarga y valida todo; luego se sube a un área de carga y se activa de una
// vez con catalog_activate. Si algo falla, el catálogo que ve la app sigue siendo el anterior.
// La clave privilegiada se lee de .env.importador (no se sube a git) y no sale de este ordenador.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { collectProducts, invalidProductIds, subcategories } from '../src/mercadona/adapter.ts'

const DATASET = 'datania/mercadona-catalog'
const CONTEXT = 'datania' // almacén desconocido: los precios son de referencia
const args = process.argv.slice(2)
const dryRun = args.includes('--prueba')
const outFile = args.includes('--salida') ? args[args.indexOf('--salida') + 1] : null

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(...a)

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'menu-para-dos-importador/1.0' } })
      if (res.ok) return await res.json()
      if (res.status === 404 || attempt >= 3) throw new Error(`HTTP ${res.status}`)
    } catch (e) {
      if (attempt >= 3) throw e
    }
    await sleep(1500 * attempt)
  }
}

function readEnv(file) {
  if (!existsSync(file)) return {}
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
  )
}

function serviceKeyProblem(key) {
  if (!key) return 'falta SUPABASE_SERVICE_ROLE_KEY en .env.importador'
  if (key.startsWith('sb_publishable_')) return 'esa es la clave pública (publishable); hace falta la secreta'
  if (key.startsWith('sb_secret_')) return null
  try {
    const role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role
    if (role !== 'service_role') return `esa clave es de «${role}»; hace falta la service_role`
  } catch {
    return 'la clave no tiene el formato esperado'
  }
  return null
}

// 1. Revisión de la copia: la más reciente, fijada para que todo salga de la misma.
const commits = await getJson(`https://huggingface.co/api/datasets/${DATASET}/commits/main`)
const revision = commits?.[0]?.id
const sourceDate = commits?.[0]?.date?.slice(0, 10)
if (!revision || !sourceDate) throw new Error('No se ha podido saber la revisión de la copia')
const base = `https://huggingface.co/datasets/${DATASET}/resolve/${revision}`
log(`Copia ${DATASET} · revisión ${revision.slice(0, 7)} del ${sourceDate}`)

// 2. Descarga y validación (sin tocar Supabase).
const subs = subcategories(await getJson(`${base}/categories.json`))
const files = new Map()
for (const [i, s] of subs.entries()) {
  try {
    files.set(s.id, await getJson(`${base}/categories/${s.id}.json`))
  } catch (e) {
    files.set(s.id, e instanceof Error ? e : new Error(String(e)))
    console.error(`  ✗ categoría ${s.id} (${s.parent} › ${s.name}): ${e.message ?? e}`)
  }
  process.stdout.write(`\r  categorías ${i + 1}/${subs.length}`)
  await sleep(150)
}
log('')
const { products, invalid, categoryIds } = collectProducts(subs, files, { context: CONTEXT, priceDate: sourceDate })
// Las fichas rechazadas no son ausencias: se conserva su última ficha válida y no se marcan ausentes.
const invalidIds = invalidProductIds(invalid)
log(`Validado: ${products.length} productos de ${categoryIds.length} categorías; ${invalid.length} fichas descartadas.`)
log('  Las descartadas conservan su última ficha válida y no se marcan ausentes.')
for (const x of invalid.slice(0, 10)) log(`  descartada ${x.id ?? '?'}: ${x.error}`)
if (invalid.length > 10) log(`  … y ${invalid.length - 10} más (sus ids se guardan en la importación)`)

if (outFile) {
  writeFileSync(outFile, JSON.stringify({ revision, sourceDate, categoryIds, products, invalid }, null, 1))
  log(`Guardado en ${outFile}`)
}
if (dryRun) {
  log('Prueba terminada: no se ha tocado Supabase.')
  process.exit(0)
}

// 3. Subida al área de carga y activación de una vez.
const env = { ...readEnv('.env.local'), ...readEnv('.env.importador') }
const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL
const key = env.SUPABASE_SERVICE_ROLE_KEY
const problem = !url ? 'falta SUPABASE_URL' : serviceKeyProblem(key)
if (problem) {
  console.error(`No se importa: ${problem}. Mira docs/importar-catalogo.md.`)
  process.exit(1)
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// Cargas que se quedaron a medias en otra ejecución: se dan por fallidas y se limpia su carga.
const { data: stale, error: staleError } = await db.from('catalog_imports').select('id').eq('status', 'cargando')
if (staleError) throw new Error(`No se puede leer catalog_imports: ${staleError.message} (¿has ejecutado 0013?)`)
for (const s of stale ?? []) {
  await db.from('catalog_staging').delete().eq('import_id', s.id)
  await db.from('catalog_imports').update({ status: 'fallida', error: 'abandonada', finished_at: new Date().toISOString() }).eq('id', s.id)
}

const { data: imp, error: impError } = await db
  .from('catalog_imports')
  .insert({
    context: CONTEXT,
    source: DATASET,
    source_revision: revision,
    source_date: sourceDate,
    warehouse: null,
    category_ids: categoryIds,
    expected_count: products.length,
    invalid_ids: invalidIds,
    invalid_count: invalid.length,
    invalid_sample: invalid.slice(0, 50),
  })
  .select('id')
  .single()
if (impError) {
  const hint = /invalid_(ids|count|sample)/.test(impError.message) ? ' (¿has ejecutado 0014_catalog_invalid.sql?)' : ''
  throw new Error(`No se puede empezar la importación: ${impError.message}${hint}`)
}

async function fail(message) {
  await db.from('catalog_staging').delete().eq('import_id', imp.id)
  await db.from('catalog_imports').update({ status: 'fallida', error: message, finished_at: new Date().toISOString() }).eq('id', imp.id)
  console.error(`\n✗ Importación fallida: ${message}\n  El catálogo de la app no ha cambiado.`)
  process.exit(1)
}

const BATCH = 500
for (let i = 0; i < products.length; i += BATCH) {
  const rows = products.slice(i, i + BATCH).map((p) => ({ ...p, import_id: imp.id }))
  const { error } = await db.from('catalog_staging').insert(rows)
  if (error) await fail(`subiendo productos ${i + 1}–${i + rows.length}: ${error.message}`)
  process.stdout.write(`\r  subidos ${Math.min(i + BATCH, products.length)}/${products.length}`)
}
log('')
const { data: count, error: actError } = await db.rpc('catalog_activate', { p_import: imp.id })
if (actError) await fail(actError.message)
log(`✓ Catálogo activado: ${count} productos con precios de referencia del ${sourceDate} (almacén desconocido).`)
