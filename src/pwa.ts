import { registerSW } from 'virtual:pwa-register'

// La PWA instalada puede quedarse con el HTML/JS antiguos aunque Vercel ya tenga el nuevo.
// Al detectar un service worker nuevo, recargamos una sola vez; además comprobamos al volver
// a la app y cada hora, para que una pestaña abierta durante días no se quede atrás.
let reloading = false

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })
}

registerSW({
  immediate: true,
  onNeedRefresh() {
    window.location.reload()
  },
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => {
      if (document.visibilityState === 'visible') void registration.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    window.setInterval(() => void registration.update().catch(() => {}), 60 * 60 * 1000)
  },
})
