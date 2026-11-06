// Empaqueta cada función serverless en un JS autocontenido. Vercel ejecuta api/**/*.mjs
// sin depender de imports TS fuera de api/; el fuente mantenible vive en server/.
import { readdirSync, rmSync } from 'node:fs'
import { build } from 'vite'

const outDir = 'api/mercadona'
for (const name of ['status', 'session', 'proposal', 'apply', 'health']) {
  const file = `${outDir}/${name}.mjs`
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
      outDir,
      lib: {
        entry: `server/mercadona/${name}.ts`,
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
