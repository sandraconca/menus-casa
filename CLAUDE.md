# Menú semanal para dos — contexto para Claude Code

## Qué es
PWA (web instalable en el móvil) para que una pareja organice el menú semanal de comidas y cenas.
A partir de una base de platos clasificados, genera una semana equilibrada y variada.
Usuarias/os: 2 personas, cada una desde su móvil (iPhone o Android), datos sincronizados.
Alcance actual: menú, recetas con ingredientes/cantidades, lista de la compra con catálogo de Mercadona
(fases A, B y C2) y D1 (cálculo puro de envases y coste). D2-D4 están pendientes.

Plan de producto completo (documento): (documento privado)
Nombre de la app: **Menú para dos**.
Especificación técnica: `docs/especificacion.md` (léela antes de cualquier tarea).
Diseño: `docs/mockup/*.dc.html` = referencia visual exacta de cada pantalla (HTML con estilos en línea).
Prompts por fase: `docs/prompts-fases.md`.
Platos iniciales ya clasificados: `datos/platos.csv` (36 platos; recetas en `datos/recetas.csv`).

## Stack (no cambiar sin preguntar)
- Vite + React + TypeScript (strict) + Tailwind CSS
- vite-plugin-pwa (manifiesto, iconos, instalable)
- React Router
- Supabase (Postgres + Auth + RLS) con `@supabase/supabase-js`
- Vitest para tests
- Despliegue: GitHub (repo privado) → Vercel (plan Hobby)
- Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` en `.env.local` (nunca subirlo a git)

## Estructura
```
CLAUDE.md
docs/especificacion.md        modelo de datos, reglas y algoritmo
datos/platos.csv              36 platos clasificados para importar (separador ; , UTF-8)
datos/platos_plantilla.csv    plantilla vacía con 3 ejemplos
docs/mockup/                  pantallas de diseño (.dc.html)
public/img/hipopotamos.jpg    ilustración de Inicio (obra de la dueña: usar tal cual)
supabase/migrations/          SQL numerado: 0001_init.sql, 0002_...
src/generator/                generador: funciones PURAS + tests (sin Supabase, sin React)
src/shopping/                 cálculo puro de la lista y de los productos (tests)
src/mercadona/                adaptador puro del catálogo y sus formatos (tests)
src/lib/supabase.ts           cliente de Supabase
src/pages/                    Semana, Platos, Compra, Ajustes, Login
src/components/
scripts/importar-catalogo.mjs importador del catálogo (clave secreta solo en local)
supabase/checks/              comprobaciones SQL de cada migración
public/                       iconos PWA
```

## Estado (04/11/2026)
- Implementado y probado en local: fases A (recetas), B (lista sin catálogo), C2 (catálogo, selector, fotos,
  producto habitual y búsqueda progresiva con alias/sinónimos) y D1 (cálculo puro de envases y coste).
  213 pruebas y compilación de producción correctas. D1 no cambia interfaz ni Supabase.
- La búsqueda usa `ingredients.aliases` (0010) y `src/mercadona/search.ts`; no renombra ingredientes ni fusiona
  alimentos. La cantidad manual de D1 se diseña por lista + contexto + producto, y las equivalencias por
  producto + contexto + formato.
- Estado remoto comprobado con la clave pública: 0013 está aplicada (las tablas y `catalog_activate` responden)
  y 0014 también (las columnas `invalid_ids`/`invalid_count`/`invalid_sample` resuelven). Las filas del catálogo,
  la importación real y la app publicada no se pudieron verificar sin una sesión autenticada. No dar por hecho
  el estado remoto.
- No ejecutar importaciones con escritura, migraciones remotas ni despliegues sin autorización.

## Principios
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

## Comandos
- `npm run dev` — servidor local
- `npm run test` — tests (Vitest)
- `npm run build` — build de producción
