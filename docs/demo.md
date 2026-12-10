# Demo pública

La demo es la misma app compilada en **modo demo** (`VITE_DEMO=1`). Se publica como un proyecto de
Vercel aparte, sin ninguna variable secreta.

## Cómo funciona

- **Sin login ni servidor.** `src/lib/supabase.ts` crea un cliente de Supabase cuyo `fetch` responde
  `src/demo/db.ts`. Ese fichero imita la API REST de PostgREST, con las tablas en memoria. Solo cubre lo que
  usa la app: filtros, `or`, orden, `upsert`, índices únicos (error `23505`) y la función
  `finish_purchase_list`. No hay tiempo real entre móviles: `channel()` no hace nada.
- **Datos de ejemplo** (`src/demo/seed.ts`), creados en el navegador la primera vez:
  - Los 36 platos de `datos/platos.csv` y sus ingredientes de `datos/recetas.csv`, validados con las
    mismas funciones que la importación de la app.
  - Las reglas por defecto (`DEFAULT_RULES`) y una cena fuera fija el sábado.
  - Cuatro semanas pasadas y la actual, generadas con el generador de la app. Las fechas van **respecto a
    hoy**, así que la demo nunca se queda vieja.
  - La muestra del catálogo de Mercadona (`datos/muestra-catalogo.json`, 21 productos públicos), una
    Próxima compra a medias, una compra anterior y algunos habituales.
- **Editable.** Se puede generar, cambiar platos, marcar la compra o crear platos. Los cambios se guardan
  en `localStorage` (clave `menu-para-dos-demo-v1`) de ese navegador. «Restablecer la demo», en Ajustes,
  vuelve a los datos de ejemplo.
- **Funciones con conexión externa: visibles pero bloqueadas.** «Ideas con IA», «Completar con IA»,
  «Importar receta» (webs y vídeos de TikTok) y «A Mercadona» muestran una nota «Demo: disponible
  conectando…» y no llaman al servidor. Hay dos barreras:
  1. El botón abre la nota (`showDemoNote` en `src/demo/DemoUi.tsx`).
  2. Las funciones de `src/lib` que llaman a `/api/*` fallan antes de hacer la petición.

  Además, el proyecto de Vercel de la demo no tiene claves: aunque alguien llamara a `/api/*` a mano,
  fallaría.
- **Aviso arriba:** «Demo · Datos de ejemplo · Los cambios se guardan solo en este navegador · Código
  en GitHub».

## La app real no cambia

`IS_DEMO` es una constante que Vite fija al compilar. En el build normal todo el código de `src/demo` y los
datos de ejemplo desaparecen del paquete. En el build de la demo no se leen `VITE_SUPABASE_URL` ni
`VITE_SUPABASE_ANON_KEY`, así que no aparecen en él aunque existan en `.env.local`.

Se comprueba así:

```bash
npm run build       # 0 ficheros con «menu-para-dos-demo» en dist/assets
npm run build:demo  # 0 ficheros con «supabase.co» en dist/assets
```

## Probarla en local

```bash
npm run dev:demo    # http://localhost:5175
```

## Publicarla (proyecto de Vercel aparte)

1. En Vercel: **Add New → Project** e importa el mismo repositorio de GitHub.
2. Cambia el nombre del proyecto (por ejemplo, `menu-para-dos-demo`).
3. En **Build and Output Settings**, activa **Build Command** y escribe `npm run build:demo`.
4. **No añadas ninguna variable de entorno.**
5. **Deploy.** Cada push a `main` actualiza la app real y la demo.

## Regenerar los datos de ejemplo

Los datos salen de `datos/*.csv` y `datos/muestra-catalogo.json` al abrir la demo, así que basta con
cambiar esos ficheros. Para que quien ya la abrió vea los datos nuevos, sube la versión de `STORAGE_KEY` en
`src/demo/db.ts`, por ejemplo a `-v2`.

Antes de publicar datos nuevos, revisa que no tengan nada personal: nombres, correos, direcciones ni notas
privadas.
