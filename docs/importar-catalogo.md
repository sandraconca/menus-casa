# Cargar el catálogo de Mercadona

Se hace la primera vez y luego cuando quieras precios más recientes. La copia de datania se actualiza los lunes.

El catálogo se carga desde tu ordenador. La clave secreta de Supabase solo está ahí, en un archivo que no se sube a GitHub. Ni la app ni Vercel la tienen.

## 1. Preparar la base de datos (una sola vez)

1. En Supabase, abre **SQL Editor**, pega el contenido de `supabase/migrations/0013_catalog.sql` y pulsa **Run**. Debe salir «Success».
2. Pega el contenido de `supabase/migrations/0014_catalog_invalid.sql` y pulsa **Run**. Debe salir «Success». Esta migración añade a la importación la lista de fichas rechazadas por validación y evita que se confundan con productos ausentes.
3. Pega el contenido de `supabase/checks/0013_catalog_checks.sql` y pulsa **Run**. Sale una tabla con 8 pruebas: todas deben tener `ok = true`.
4. Pega el contenido de `supabase/checks/0014_catalog_invalid_checks.sql` y pulsa **Run**. Debe salir una prueba con `ok = true`. Las pruebas no cambian nada.

**Mientras 0013 y 0014 no estén ejecutadas, la pantalla Compra o el importador darán error.**

## 2. Guardar la clave secreta (una sola vez)

1. En Supabase: **Project Settings → API Keys**. Copia la clave **secret**: empieza por `sb_secret_`. Si solo ves las claves antiguas, copia la **service_role**.
   - No copies la *publishable* ni la *anon*: con esas, el importador no puede escribir y te avisará.
2. En `D:\COMIDA`, crea un archivo llamado exactamente `.env.importador` con esta línea:

   ```
   SUPABASE_SERVICE_ROLE_KEY=pega_aquí_la_clave
   ```

   La dirección del proyecto la coge de `.env.local`, que ya tienes.

Esta clave puede hacerlo todo en tu base de datos. No la pegues en ningún otro sitio: ni en Vercel, ni en `.env.local`, ni en un chat.

## 3. Importar

Abre una terminal en `D:\COMIDA` y prueba primero sin tocar nada:

```bash
node scripts/importar-catalogo.mjs --prueba
```

Debe acabar con algo como «Validado: 3052 productos de 109 categorías». Después importa de verdad:

```bash
node scripts/importar-catalogo.mjs
```

Tarda uno o dos minutos y acaba con «✓ Catálogo activado: … productos». A partir de ahí, en Compra → un ingrediente → **Elegir producto** ya salen productos.

## Si algo falla

El importador funciona en «todo o nada». Si falla la descarga, si falta alguna categoría o si se corta a medias, **el catálogo que ve la app no cambia**. Lee el mensaje y vuelve a ejecutarlo más tarde.

Tampoco se activa si trae muchos menos productos que la vez anterior, por si la copia de origen viniera incompleta.

Los productos que dejan de aparecer no se borran: se marcan como ausentes y la app avisa en las líneas que los usan.

### Fichas rechazadas y fichas ausentes no son lo mismo

El adaptador puede descartar una ficha que no entiende (sin precio, sin nombre, método de venta desconocido…). Esa ficha **no** se marca como ausente: se conserva la última ficha válida del producto y el motivo queda guardado en la importación (`invalid_count` e `invalid_sample`). Así un fallo temporal de la fuente no hace desaparecer un producto que sigue a la venta. Si se descartan más del 5 % de las fichas, no se importa nada.

La app aplica el producto habitual a una semana nueva solo si su ficha sigue disponible: ni ausente de la última copia ni marcada como no publicada por Mercadona. La asociación histórica se conserva, pero no se usa automáticamente.
