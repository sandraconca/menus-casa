// Modo demo pública (VITE_DEMO=1 al compilar): sin login ni servidor. Los datos de ejemplo viven en el
// navegador de quien la visita (docs/demo.md). En el build normal esta constante es false y todo el
// código de src/demo desaparece del paquete.
export const IS_DEMO = import.meta.env.VITE_DEMO === '1'

export const DEMO_HOUSEHOLD = '00000000-0000-4000-8000-000000000001'
export const DEMO_USER = '00000000-0000-4000-8000-000000000002'
export const DEMO_REPO = 'https://github.com/sandraconca/menus-casa'
