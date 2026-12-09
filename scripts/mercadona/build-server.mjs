// Empaqueta cada función serverless en un JS autocontenido. Vercel ejecuta api/**/*.mjs
// sin depender de imports TS fuera de api/; el fuente mantenible vive en server/.
import { readdirSync, rmSync } from 'node:fs'
import { build } from 'vite'

const outDir = 'api/mercadona'
const entries = [
  ...['status', 'session', 'proposal', 'apply'].map((name) => ({ name, entry: `server/mercadona/${name}.ts`, dir: outDir })),
  // «Ideas con IA» (server/ideas.ts → api/ideas.mjs).
  { name: 'ideas', entry: 'server/ideas.ts', dir: 'api' },
  // «Importar receta» (server/import.ts → api/import.mjs).
  { name: 'import', entry: 'server/import.ts', dir: 'api' },
  // «Completar con IA» en Editar plato (server/complete.ts → api/complete.mjs).
  { name: 'complete', entry: 'server/complete.ts', dir: 'api' },
]
for (const { name, entry, dir } of entries) {
  const file = `${dir}/${name}.mjs`
  try {
    rmSync(file)
  } catch {
    // La primera compilación aún no tiene el archivo.
  }
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    build: {
      ssr: true,
      minify: false,
      emptyOutDir: false,
      outDir: dir,
      lib: {
        entry,
        formats: ['es'],
        fileName: name,
      },
      rollupOptions: {
        output: {
          entryFileNames: `${name}.mjs`,
        },
      },
    },
  })
}
// Limpia chunks compartidos antiguos si existieran.
for (const file of readdirSync(outDir)) {
  if (file.startsWith('http-') || file.endsWith('.js')) rmSync(`${outDir}/${file}`)
}
