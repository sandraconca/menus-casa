# Plan del paso D: envases, cantidad de compra y coste

Fecha: 4 de noviembre de 2026. Proyecto: Menú para dos (`D:\COMIDA`).
Basado en `docs/continuacion-compra-catalogo-fotos.md` (apartados 7 y 8) y en el estado real de C2.

## 0. Estado de D1 (4/11/2026)

D1 está implementado y probado **solo en local**, en `src/shopping/purchase.ts` y `purchase.test.ts` (23 pruebas).
No cambia la interfaz ni Supabase: es cálculo puro. Las decisiones acordadas quedan fijadas así:

- Se agrupa por producto antes de redondear y se conserva el origen de cada ingrediente.
- La cantidad manual se guarda por **lista + contexto de catálogo + producto**, no por ingrediente.
- Las equivalencias se guardan por **producto + contexto + formato** y solo se aplican si la huella del formato coincide.
- Necesario, ya tenéis, a comprar y coste se devuelven separados; lo desconocido queda en `review`, nunca en cero.
- Envases fijos, multipacks, escurrido, piezas, peso variable, granel y cantidades desconocidas tienen reglas propias.

## 1. Alcance y límites

- Se mantiene la lista en nuestra app: sin cuenta de Mercadona, sin carrito, sin pedidos ni pagos.
- Se conservan las fotos, el selector de producto, el catálogo común de solo lectura y las decisiones por hogar.
- La caché de fotos no convierte la lista en offline: sin conexión siguen viéndose las fotos ya vistas, pero
  los datos de la lista necesitan red. No se promete funcionamiento completo sin conexión.
- No se tocan las reglas del generador ni las fases A/B/C ya implementadas.

## 2. Cálculo puro: `src/shopping/purchase.ts`

Módulo puro, sin React ni Supabase, con tests. Recibe necesidades (`weekNeeds`), decisiones, productos,
equivalencias y cantidades manuales; devuelve líneas de compra y totales. La necesidad se sigue recalculando
desde el menú. La clave de una línea es el producto: dos ingredientes con el mismo producto se convierten a la
base del envase y se suman antes de aplicar `techo`.

Para cada ingrediente se separan tres cosas:

1. **Necesario**: lo que piden las recetas, por unidad (g, ml, ud).
2. **Ya tenéis**: lo descontado con «Ya tengo» en esa misma unidad.
3. **A comprar**: la conversión del pendiente (`máx(0, necesario − ya tenéis)`) al formato comercial.

### Conversión

| Caso | Regla |
| --- | --- |
| Envase fijo, misma dimensión (g/ml/ud) | `envases = techo(pendiente / usable_qty)`; compra = envases × usable_qty |
| Multipack | `usable_qty` ya es el total aprovechable del pack; no se vuelve a multiplicar por `total_units` |
| Peso escurrido | Se usa `usable_qty` con base `escurrido` para necesidades en g; se avisa «peso escurrido» |
| Producto por piezas | Receta en ud y envase en ud: directo con `usable_qty` |
| Receta en ud, producto por peso | Solo con equivalencia revisada `1 ud ≈ X g`; sin ella, «Revisar cantidad de compra» |
| Receta en g/ml, producto por piezas | Solo si el envase declara peso y piezas (se deriva el peso por pieza) o hay equivalencia revisada |
| Peso variable (`approx_size`) | Se calcula con `≈`; el precio y la cantidad son orientativos |
| Granel | Se respeta `min_amount` y `step`; se pide peso, no envases; coste por peso |

Reglas transversales:

- Si dos ingredientes usan el mismo producto, se convierten primero sus pendientes a la base del producto y se
  **suman antes de redondear**. Se conserva la procedencia de cada ingrediente para «Ya tengo» y para la ficha.
- Redondeo con tolerancia para no añadir un envase de más en límites exactos (1000 g / 500 g = 2, no 3).
- g y ml no se convierten entre sí; peso seco/cocido y neto/escurrido tampoco se inventan.
- Si falta un dato imprescindible, la línea queda en `revisar`; nunca se rellena con una suposición.

## 3. Datos que se guardan (migración 0015, sin aplicar todavía)

La cantidad manual futura **no se guarda por ingrediente**: su clave es
`purchaseKey(listId, context, productId)` = `listId|context|productId`. Así dos ingredientes que comparten
producto comparten una sola decisión de compra y no se duplica al editar.

En `shopping_list_ingredients` (o una tabla de compra por lista, a decidir en D2):

- `buy_qty numeric` y `buy_unit` (`envases` | `g` | `ml` | `ud`): cantidad final editada. `null` = automático.
- `buy_format text`: huella del formato del producto cuando se editó a mano (para invalidar si cambia).
- `have_amounts jsonb`: lo que cubrió «Tengo todo», por unidad, en vez de un booleano que oculta necesidades nuevas.
- `bought_amounts jsonb` (o ampliar `bought_qty`): lo que faltaba al marcar «Comprado», también con varias unidades.

Tabla nueva `product_equivalences` (por hogar):

- `household_id`, `product_id`, `piece_grams > 0`, `format text`, `updated_at`; clave por hogar, producto y contexto.
- RLS por hogar, `grant` a `authenticated`, y publicación Realtime si debe sincronizarse.
- Sustituye el uso de `household_products.piece_grams` para equivalencias; el campo antiguo se conserva por
  compatibilidad y no se borra.

La huella (`formatFingerprint`) incluye método de venta, tamaño, formato, pack, unidades, peso escurrido,
aprovechable y base. No incluye solo el precio: un cambio de precio no invalida la cantidad editada.

## 4. Edición y estados

- La hoja del artículo muestra **Necesitáis · Ya tenéis · Comprar**, con la propuesta automática y su unidad.
- La cantidad final se puede editar (envases, peso o piezas). Si baja de lo pendiente, se avisa de la diferencia.
- «Volver al cálculo automático» borra `buy_qty`/`buy_unit` y la huella; vuelve a proponer.
- Si cambia el producto o su formato:
  - se desmarca «Comprado» y se limpia `bought_amounts` (no se conserva para otro producto/formato);
  - la cantidad manual queda marcada como obsoleta y se pide revisión;
  - las equivalencias con otra huella no se aplican.
- Si el producto está ausente o no publicado: se conserva la asociación y el último precio válido, se avisa y no
  se aplica solo el habitual. El coste se marca como orientativo o pendiente.
- «Tengo todo» guarda las cantidades cubiertas. Si el menú añade unidades o cambia de unidad, la diferencia
  vuelve a quedar pendiente; no se oculta con un booleano.

## 5. Coste estimado

- Envase fijo: `envases × pack_price`. Granel/peso: cantidad de compra × precio de la medida, convirtiendo kg/l.
- Cada línea muestra la fecha de precios del producto (`price_date`) y, si procede, «≈» por peso variable.
- Un precio desconocido **no cuenta como cero**: se muestra el subtotal conocido y «N líneas sin precio».
- Total estimado de todo lo previsto para comprar (marcado o no), con un subtotal pendiente opcional.
- Sin gastos de envío, impuestos especiales ni otros costes del pedido.
- Fecha del total: la de los precios usados; si hay varias, se indica el intervalo. Nunca se presenta como
  precio actual de la tienda.

## 6. Interfaz y guardado

- Fila de la lista: cantidad a comprar (p. ej. «2 paquetes · ≈ 4,20 €»), foto y nombre del producto se mantienen.
- Si varias líneas comparten producto, se enseña un solo redondeo y se indica «Comparte envase con …».
- Indicador discreto de guardado: «Guardando…» mientras hay cambios en la cola, «Guardado» al terminar, y error
  separado si falla. No confundir con «cargando la lista».
- Los guardados siguen ligados a la lista/semana de origen; navegar a otra semana no aplica cambios a la anterior.
- Comprobar a 390 px: botones de 44 px, tres cantidades legibles, hojas sin desbordar y total visible.

## 7. Pruebas y ejemplos de D1

23 pruebas puras en `purchase.test.ts`, con ejemplos fijos (sin API). Algunos resultados comprobados:

| Caso | Necesario / pendiente | Producto | Compra | Coste |
| --- | --- | --- | --- | --- |
| Macarrones | 1.000 g | 500 g por paquete | 2 paquetes, 0 g de sobrante | 2,40 € (a 1,20 €) |
| Arroz con «ya tengo» | 500 g, 100 g en casa | 500 g por paquete | 400 g pendientes → 1 paquete, 100 g de sobrante | 2,00 € |
| Atún | 400 g | pack 6 × 360 g escurridos | 2 packs, 320 g de sobrante | 8,40 € |
| Huevos | 6 ud | 12 ud por paquete | 1 paquete | 3,05 € |
| Cebolla | 2 ud, equivalencia 150 g/ud | malla de 1.000 g | 300 g → 1 malla | 1,50 € |
| Gambón | 400 g | granel, paso 150 g | 450 g | 5,83 € (a 12,95 €/kg) |
| Dos ingredientes, mismo producto | 300 g + 200 g | 500 g por paquete | 1 paquete (no 2) | según precio |

También se prueban: multipack, escurrido, peso variable, producto sin contenido, precio desconocido, cantidad
manual por lista/contexto/producto, cantidad manual de otra lista, cambio de formato, equivalencia de otro
formato, «al gusto», líneas sin producto y suma de coste/fechas.

Pendiente para D2-D4: RLS de `product_equivalences`, «Tengo todo» con varias unidades, indicador de guardado,
interfaz a 390 px y dos sesiones.

## 8. Orden de entrega

1. **D1 (hecho en local)**: `purchase.ts` puro + tests, sin tocar Supabase ni la interfaz.
2. **D2**: migración 0015 + comprobaciones SQL (preparadas, no aplicadas sin autorización) y lectura/escritura de
   las nuevas decisiones.
3. **D3**: hoja y fila con las tres cantidades, edición, vuelta al automático, coste y fechas.
4. **D4**: invalidaciones, «Tengo todo» por cantidades, indicador de guardado y comprobación en dos sesiones.

Decisiones confirmadas: agrupar por producto manteniendo las líneas por ingrediente; guardar la cantidad manual
por lista + contexto + producto; y crear `product_equivalences` por producto + contexto + formato, sin reutilizar
`household_products.piece_grams` para productos no habituales.
