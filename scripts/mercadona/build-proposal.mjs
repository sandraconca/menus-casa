// Compila solo la capa pura de propuesta para que el comando Node pueda usarla sin un runtime TS.
// Genera scripts/mercadona/.build/proposal.js, que está ignorado por Git.
import { build } from 'vite'

await build({
  configFile: false,
  publicDir: false,
  logLevel: 'silent',
  build: {
    ssr: true,
    minify: false,
    emptyOutDir: true,
    outDir: 'scripts/mercadona/.build',
    lib: {
      entry: 'scripts/mercadona/proposal-entry.ts',
      formats: ['es'],
      fileName: 'proposal',
    },
  },
})
