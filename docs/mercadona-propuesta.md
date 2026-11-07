# Propuesta de carrito de Mercadona desde Gordi's

**Estado:** flujo publicado en Vercel Functions + Supabase.  
**Regla actual:** cada producto elegido se envía con **una unidad de venta**. Las cantidades se ajustan
después en la app de Mercadona.

## 1. Qué se envía

`src/shopping/mercadona-proposal.ts` recorre las necesidades de la semana y descarta:

- ingredientes quitados;
- básicos que nadie ha pedido;
- ingredientes ya marcados como comprados;
- ingredientes cubiertos con «ya lo tengo»;
- productos que Mercadona ya no vende o no publica.

Cada producto se agrupa una sola vez, aunque varios ingredientes lo compartan. Para cada producto:

- si **no está** en el carrito, se añade con **1 unidad** (o el mínimo de venta si es al peso);
- si **ya está**, no se toca ni se reduce;
- si cambió el formato respecto a la copia importada, se envía igual;
- si no tiene producto elegido o Mercadona no lo publica, queda pendiente con su motivo.

No se eligen sustitutos automáticamente. No se envían cantidades de receta, envases calculados,
equivalencias, unidades manuales ni avisos de formato.

| Situación | Propuesta |
|---|---|
| Producto elegido y ausente del carrito | Añadir 1 unidad de venta |
| Producto ya presente | No tocar |
| Varios ingredientes, mismo producto | Una sola línea |
| Producto al peso | Cantidad mínima que permite la tienda |
| Sin producto elegido | Pendiente: «Elegir» |
| Producto no publicado | Pendiente; no se envía |
| Formato actual distinto | Se envía igual |

## 2. Vista previa y escritura

La vista previa muestra producto, formato, cantidad actual en el carrito, cantidad final, precio
actual y motivo si queda pendiente. El coste añadido es la suma de una unidad de cada producto
seleccionado; el total del carrito se muestra aparte. Un precio desconocido queda como pendiente y
nunca se cuenta como cero.

La propuesta devuelve una huella que incluye cuenta, carrito, versión, semana, lista, decisiones,
extras y líneas del carrito. El servidor:

1. verifica el JWT de Supabase y el hogar;
2. lee la lista desde Supabase, no del navegador;
3. consulta el carrito y las fichas actuales de Mercadona;
4. relee el carrito antes de escribir;
5. conserva **todas** las líneas existentes, incluidas las ajenas;
6. aplica solo las líneas seleccionadas y verifica el resultado.

Nunca se vacía el carrito ni se borran productos. Enviar a Mercadona **no** marca nada como comprado
en Gordi's.

## 3. Nube

- Frontend: Vercel.
- Servidor: Vercel Functions en `server/mercadona/*`, empaquetadas a `api/mercadona/*.mjs`.
- Datos y autenticación: Supabase.
- Sesión de Mercadona: refresh token cifrado con AES-256-GCM en `mercadona_sessions`; la clave vive
  solo en Vercel (`MERCADONA_TOKEN_KEY`).
- Operaciones: `mercadona_operations` con idempotencia y una sola operación pendiente por carrito.
- Renovación del token: lease atómico en Postgres.
- Un timeout no se reintenta a ciegas: se lee el carrito y se devuelve un estado pendiente de
  comprobación si no se puede confirmar.

Los detalles de configuración están en [`mercadona-cloud.md`](mercadona-cloud.md).

## 4. Pruebas

`src/shopping/purchase.test.ts` y `src/shopping/mercadona-proposal.test.ts` cubren:

- una unidad aunque la receta pida varias;
- agrupación de varios ingredientes con el mismo producto;
- productos comprados, quitados o ya cubiertos;
- ingrediente sin producto;
- producto no publicado;
- formato distinto que se envía igual;
- mínimo de venta al peso;
- precio desconocido que no suma cero;
- carrito existente que no se toca;
- huella distinta si cambia la versión del carrito.

**241 pruebas del proyecto correctas** y compilación correcta.

## 5. Límites

- No hay pedidos, checkout, pago ni sincronización automática.
- Las cantidades de las recetas se quedan en la ficha del plato; no se usan en Compra.
- Las tablas y columnas antiguas (`shopping_purchases`, `product_equivalences`, `buy_qty`, etc.) se
  conservan por compatibilidad, pero ya no se usan desde la interfaz.
