/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // Modo de pruebas (npm run dev -- --mode mock): las funciones /api las sirve el Supabase simulado.
  server: mode === 'mock' ? { proxy: { '/api': 'http://127.0.0.1:54321' } } : undefined,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['img/logo-gordis.png', 'img/icono-gordis/pwa-192x192.png', 'img/icono-gordis/apple-touch-icon.png'],
      manifest: {
        name: 'Menú para dos',
        short_name: 'Menú para dos',
        description: 'Menú semanal de comidas y cenas para tu hogar y lista de la compra',
        lang: 'es-ES',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#FBF4E6',
        theme_color: '#FBF4E6',
        icons: [
          { src: 'img/icono-gordis/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'img/icono-gordis/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'img/icono-gordis/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,jpg,svg}'],
        // Fotos de productos de Mercadona que ya se han visto: se guardan para verlas sin red.
        // Solo respuestas CORS correctas (status 200); con límite para no llenar el móvil.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === 'https://prod-mercadona.imgix.net' && url.pathname.startsWith('/images/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fotos-productos',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 24 * 60 * 60, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
}))
