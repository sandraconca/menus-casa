# Menú semanal para dos — contexto para Claude Code

## Qué es
PWA (web instalable en el móvil) para que un hogar (una persona, una pareja o una familia; en uso: una pareja)
organice el menú semanal de comidas y cenas.
A partir de una base de platos clasificados, genera una semana equilibrada y variada.
Usuarias/os: 2 personas, cada una desde su móvil (iPhone o Android), datos sincronizados.
Alcance actual: menú, recetas, lista con catálogo de Mercadona y compra (A, B, C2, D1-D4, D5 y rediseño
premium publicados). La integración con el carrito de Mercadona está publicada en Vercel Functions y
Supabase; requiere conectar la cuenta una vez y todavía no se ha probado una escritura real desde el móvil.

Plan de producto completo (documento): (documento privado)
Nombre de la app: **Menú para dos**.
Especificación técnica: `docs/especificacion.md` (léela antes de cualquier tarea).
Diseño: `docs/diseno-cuaderno.md` y `docs/mockup/cuaderno/` = referencia visual actual (estilo «cuaderno ilustrado», sustituye a `docs/diseno-premium.md` y `docs/mockup/premium/`).
Prompts por fase: `docs/prompts-fases.md`.
Platos iniciales ya clasificados: `datos/platos.csv` (36 platos; recetas en `datos/recetas.csv`).

## Stack (no cambiar sin preguntar)
- Vite + React + TypeScript (strict) + Tailwind CSS
- vite-plugin-pwa (manifiesto, iconos, instalable)
- React Router
- Supabase (Postgres + Auth + RLS) con `@supabase/supabase-js`
- Vitest para tests
- Despliegue: GitHub (repo **público**, `main` protegida: sin force-push ni borrado) → Vercel (plan Hobby).
  Dos proyectos: la app real y la demo (`npm run build:demo`, sin variables; ver `docs/demo.md`).
- Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` en `.env.local` (nunca subirlo a git)

## Estructura
```
CLAUDE.md
docs/especificacion.md        modelo de datos, reglas y algoritmo
datos/platos.csv              36 platos clasificados para importar (separador ; , UTF-8)
datos/platos_plantilla.csv    plantilla vacía con 3 ejemplos
docs/mockup/                  pantallas de diseño (.dc.html)
public/img/logo-gordis.png   logo de Gordi's (obra de la dueña: usar tal cual)
supabase/migrations/          SQL numerado: 0001_init.sql, 0002_...
src/generator/                generador: funciones PURAS + tests (sin Supabase, sin React)
src/shopping/                 cálculo puro de la lista y de los productos (tests)
src/mercadona/                adaptador puro del catálogo y sus formatos (tests)
src/lib/supabase.ts           cliente de Supabase
src/pages/                    Semana, Platos, Compra, Ajustes, Login
src/components/
scripts/importar-catalogo.mjs importador del catálogo (clave secreta solo en local)
scripts/mercadona/            adaptador Node del carrito: lectura y cambio controlado (sesión local ignorada)
supabase/checks/              comprobaciones SQL de cada migración
public/                       iconos PWA
```

## Estado (09/12/2026)
- Rediseño «cuaderno ilustrado» publicado (merge `e7b2239`): tokens en `src/index.css` (`@theme static`),
  iconos de tinta y acuarela en `src/components/Icon.tsx`, piezas comunes en `src/components/Cuaderno.tsx`.
  Las explicaciones van detrás de un botón (i) (`InfoButton`); nada de colores ni fuentes fuera de tokens.
- Publicado en Vercel (`<URL de producción>`, commit `8eedfca`): C2, búsqueda, D1-D4, D5,
  rediseño premium, cabeceras fijas, «Próxima compra» permanente y flujo «Enviar a Mercadona» server-side.
  0017 y 0018 están aplicadas. Falta la prueba autenticada de la nueva lista y la escritura real desde móvil.
- La rama `mercadona-lectura` ya está integrada en `main`: adaptador Node aislado de React para leer el carrito
  (`npm run mercadona:cart`) y fijar una cantidad final para un producto (`npm run mercadona:set`).
  La lectura real funciona con 5 artículos y el total coincide. Se ha ejecutado **un único `PUT` controlado**
  (un producto de 1 a 2, versión 7→8, total X,XX→X,XX) con verificación posterior y sin reiniciar el carrito.
  La tienda no vende productos al peso. La comparación con la lista real del 2–8 de noviembre está en
  `src/shopping/mercadona-proposal.ts` y `docs/mercadona-propuesta.md`: se aplicaron 5 altas en un único
  `PUT` (versión 8→9, 10 líneas, total X,XX €) y una nueva vista previa quedó en 0 añadir / 5 cubiertos.
  Quedan 27 pendientes sin enviar. 243 pruebas.
- La rama `mercadona-cloud` está integrada: flujo «Enviar a Mercadona» desde Compra y servidor
  `api/mercadona/*` (Vercel Functions + Supabase). La migración 0017 está aplicada y las variables de
  Production están configuradas; falta la prueba autenticada real.
- Compra usa la lista permanente `purchase_lists` / `purchase_list_items` (0018 aplicada). No depende del
  menú ni de la semana: los menús solo aportan sugerencias; «Finalizar compra» archiva y conserva pendientes.
  Las listas semanales y sus cantidades quedan como histórico/sugerencias.
- La sesión real de Mercadona en la nube está cifrada en `mercadona_sessions`; la clave AES vive solo
  en el servidor. No usar variables `VITE_*` para credenciales. El envío exige confirmación; no hay
  pedidos, checkout, sincronización automática ni tablas nuevas fuera de 0017/0018.
- La búsqueda usa `ingredients.aliases` (0010) y `src/mercadona/search.ts`; no renombra ingredientes ni fusiona
  alimentos. Los extras no crean platos ni ingredientes ficticios.
- No ejecutar importaciones con escritura, migraciones remotas ni despliegues sin autorización.

## Principios
- **El repositorio es público.** Nada de datos personales ni secretos en el código, la documentación,
  los mensajes de commit ni los datos de ejemplo: ni correos, ni URLs de producción, ni identificadores de
  Supabase/Vercel/Mercadona, ni importes o contenidos reales de cuentas. Commits con el correo noreply de GitHub.
- La dueña del proyecto sabe SQL y Python pero NO es desarrolladora web: explica en pasos cortos
  todo lo que tenga que hacer ella fuera del código (Supabase, GitHub, Vercel, variables de entorno).
- Simplicidad antes que abstracción. Pocas dependencias; pregunta antes de añadir una nueva.
- El generador (`src/generator`) no importa nada de Supabase ni de React: recibe datos, devuelve una semana.
  Toda regla nueva lleva su test.
- Mobile-first: diseña y comprueba a 390 px de ancho. Botones de al menos 44 px. Navegación inferior.
- Interfaz en español de España. Código, nombres de tablas y variables en inglés (los valores de los
  catálogos están en español, tal cual en la especificación).
- Cambios de esquema siempre como nueva migración SQL numerada, nunca editando una ya aplicada.
- Toda tabla con datos lleva `household_id` y política RLS.
  Excepción aceptada: el catálogo común de Mercadona (`catalog_products`, `catalog_imports`, `catalog_staging`)
  es de solo lectura, no lleva `household_id` y se protege con permisos y RLS. Preferencias, listas y
  equivalencias sí son por hogar.
- Este proyecto de Supabase no concede permisos de tabla a `authenticated` por defecto: toda tabla nueva
  necesita su `grant` (0003_grants.sql deja default privileges, pero compruébalo si aparece "42501").
- Antes de cada tarea grande, propone un plan breve y espera confirmación.

## Skills del proyecto (`.claude/skills/`)
Copias sin modificar de vercel-labs/agent-skills (MIT, ver `LICENSE.md` de cada carpeta). Solo texto, sin scripts.
- `vercel-react-best-practices`: al escribir o revisar componentes React. Está pensada para Next.js; aquí
  **no aplican** las reglas `server-*`, `async-suspense-boundaries` (streaming SSR), `rendering-hydration-*`,
  `bundle-dynamic-imports` con `next/dynamic` (usar `React.lazy` + `import()`) ni `client-swr-dedup`
  (no añadir SWR sin preguntar). Sí aplican `async-parallel`, `bundle-*` (resto), `rerender-*`, `rendering-*`
  (resto), `js-*` y `advanced-*`. Las funciones de `api/` (Vercel Functions) pueden usar `async-api-routes`.
- `web-design-guidelines`: para revisar accesibilidad y UX de pantallas. Manda sobre ella lo de este
  documento y `docs/diseno-cuaderno.md`: textos en español de España (no «Title Case» ni reglas de estilo
  en inglés), colores y fuentes solo desde tokens, mobile-first a 390 px. La sección `Hydration Safety`
  no aplica (no hay SSR).

## Comandos
- `npm run dev` — servidor local
- `npm run test` — tests (Vitest)
- `npm run build` — build de producción
