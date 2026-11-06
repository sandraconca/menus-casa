# Plan de escritura de un único producto en el carrito de Mercadona

**Estado:** vista previa y mecanismo de aplicación implementados; **un `PUT` controlado ejecutado y verificado**.  
**Fecha:** 6 de noviembre de 2026.  
**Base:** `scripts/mercadona/client.mjs` y `scripts/mercadona/write-cart.mjs` (rama
`mercadona-lectura`).  
**Objetivo:** fijar una **cantidad final** para un solo producto, mostrando antes el cambio
exacto y sin tocar el resto del carrito.

## 1. Regla de oro

La API no tiene un endpoint para modificar una línea suelta. Hay que hacer un
**read-modify-write** y enviar el carrito completo:

```text
GET  /api/customers/<customer_id>/cart/
PUT  /api/customers/<customer_id>/cart/
```

El `PUT` reemplaza todas las líneas. Omitir una línea la borra. Por eso el plan exige:

- conservar todas las líneas leídas;
- conservar sus `sources`;
- enviar la `version` leída;
- no enviar nunca una lista vacía;
- no ejecutar nada sin aprobación explícita.

## 2. Condiciones previas

Antes de escribir, el cliente comprobará:

1. que hay una sesión válida y un `customer_id`;
2. que el carrito tiene `version` numérica;
3. que `lines` es un array;
4. que `open_order_id` es `null`; si hay un pedido abierto, **abortar** y no escribir;
5. que el producto objetivo tiene un `id` de tipo string;
6. que la cantidad final es un número positivo y no cambia de unidad;
7. que el cuerpo calculado contiene todas las líneas actuales más, como máximo, una línea nueva.

Cualquier campo ausente o de tipo inesperado detiene el proceso antes del `PUT`.

## 3. Construcción del cambio

### Producto que ya está en el carrito

Se conserva su línea y se cambia solo `quantity`:

```json
{
  "product_id": "ID_DEL_PRODUCTO",
  "quantity": 2,
  "sources": ["+CT"]
}
```

Las demás líneas se copian sin cambios. Los `sources` originales de cada línea se conservan
exactamente; no se inventan valores nuevos para líneas existentes.

### Producto que no está en el carrito

Se añade una línea nueva:

```json
{
  "product_id": "ID_DEL_PRODUCTO",
  "quantity": 1,
  "sources": ["+CT"]
}
```

No se modifican las líneas existentes. No se reordena el carrito por comodidad; se mantiene el
orden leído y la nueva línea se añade al final.

### Cuerpo del `PUT`

```json
{
  "version": 123,
  "lines": [
    { "product_id": "ID_1", "quantity": 1, "sources": ["+CT"] },
    { "product_id": "ID_2", "quantity": 2, "sources": ["+CT"] },
    { "product_id": "ID_NUEVO", "quantity": 1, "sources": ["+CT"] }
  ]
}
```

`version` debe ser la leída inmediatamente antes. Nunca se usa una versión de una lectura
antigua guardada en disco.

## 4. Vista previa obligatoria

Antes de enviar nada, el comando futuro mostrará:

```text
ANTES: versión 123 · 5 líneas
  - Producto A (id ...) × 1
  - Producto B (id ...) × 1
  - ...

CAMBIO PROPUESTO
  - Añadir Producto X (id ...) × 1
  - Total de líneas: 6
  - El resto de líneas se conserva sin cambios

DESPUÉS (cuerpo exacto que se enviaría)
{ "version": 123, "lines": [ ... ] }

Escribe CONFIRMO para aplicar. No se enviará nada hasta entonces.
```

La confirmación no puede ser un simple `Enter`: hará falta una palabra explícita y el comando
tendrá un modo `--plan` que solo muestra el diff. El modo de escritura no se activará por
defecto.

## 5. Idempotencia y doble pulsación

El `PUT` no ofrece una clave de idempotencia. El plan es:

1. bloquear la operación con un archivo local `.mercadona-write.lock` para que dos procesos no
   escriban a la vez;
2. si el lock existe y está vivo, abortar con un mensaje claro;
3. antes de aplicar, comprobar si el carrito ya está en el estado deseado (misma cantidad del
   producto y mismas demás líneas); si ya lo está, no enviar nada;
4. si se pierde la respuesta por timeout, **no repetir el `PUT` a ciegas**: releer el carrito;
5. si la relectura muestra el estado deseado, considerar la operación completada; si muestra
   otro estado, detenerse y mostrar el diff;
6. si se ejecuta dos veces el comando, la segunda debe detectar que el cambio ya está hecho y
   no volver a incrementar.

No se promete idempotencia del servidor: se implementa una idempotencia local basada en el
estado observado, con una ventana de seguridad.

## 6. Conflictos de versión y concurrencia

Escenario: otra persona modifica el carrito entre la lectura y el `PUT`, o la app oficial
actualiza la `version`.

Protocolo:

1. enviar el `PUT` con la versión leída;
2. si el servidor responde con conflicto de versión (`400`/`409`, a confirmar), **no reutilizar**
   el cuerpo antiguo;
3. releer el carrito completo;
4. comprobar que el producto objetivo no ha cambiado por otra persona;
5. recalcular el diff conservando todas las líneas nuevas;
6. permitir **un solo reintento** con la nueva versión;
7. si vuelve a fallar, parar y mostrar el estado actual. No hacer bucles.

Si el conflicto afecta al producto objetivo, no se reintenta: se pide revisión humana. Si el
cambio de otra persona es independiente, se conserva y se recalcula el cuerpo completo.

## 7. Verificación posterior

Después del `PUT`, el cliente hará un `GET` de comprobación y verificará:

- que el producto objetivo tiene la cantidad esperada;
- que todas las líneas anteriores siguen presentes con sus cantidades y `sources`;
- que no se ha añadido ninguna línea inesperada;
- que el total ha cambiado de forma coherente con el producto modificado;
- que el carrito no ha quedado vacío.

Si algo no coincide, se detiene y se muestra el estado actual. **No se hace un rollback
automático**: restaurar el carrito sería otra escritura y podría pisar cambios de otra persona.
Cualquier restauración requeriría una nueva aprobación explícita.

## 8. Alcance implementado y límites

Implementado en `scripts/mercadona/`:

- construcción de la propuesta con cantidad final, conservando todas las líneas y `sources`;
- vista previa por defecto y aplicación solo con `--apply` + huella exacta;
- segunda lectura antes del `PUT`;
- `PUT` único, sin reintentos automáticos;
- verificación posterior mediante `GET`;
- bloqueo local de procesos simultáneos;
- errores diferenciados para sesión, acceso, límite, validación, conflicto y timeout ambiguo.

Sigue **sin implementarse**:

- sincronización automática;
- botón de envío en la interfaz;
- escritura desde React o desde el navegador;
- almacenamiento remoto de la sesión;
- tablas nuevas;
- pedidos, checkout, pago o vaciado del carrito;
- reintentos ilimitados o escrituras en segundo plano.

La sesión sigue siendo local, ignorada por Git y tratada como una contraseña.

## 9. Pruebas con datos ficticios

La implementación incluye **268 pruebas del proyecto** (incluidas las de escritura y la
propuesta de carrito), con carritos ficticios, para:

- fijar una cantidad final mayor, menor o igual (no-op);
- conservar todas las líneas y `sources`;
- permitir añadir a un carrito inicialmente vacío, sin enviar nunca un cuerpo vacío;
- rechazar cantidad cero, negativa o decimal;
- rechazar un producto por pieza en la primera prueba;
- rechazar `version` ausente o inválida y `open_order_id` no nulo;
- detectar líneas duplicadas o sin `sources`;
- distinguir un `400` de validación de un conflicto de versión;
- no reintentar un timeout y marcarlo como ambiguo;
- verificar el estado posterior.

Ninguna prueba usará el token real ni enviará peticiones de escritura a Mercadona.

## 10. Secuencia de ejecución real (realizada una vez)

1. Producto elegido: **producto de prueba**, envase fijo.
2. Vista previa: versión 7, cantidad 1 → 2, huella `f48cd60bf8479f64`.
3. Confirmación explícita de la usuaria.
4. El modo `--apply` releyó el carrito, comprobó la huella y envió un único `PUT`.
5. Verificación posterior: cantidad 2, cinco líneas conservadas, versión 8 y total X,XX €.
6. Repetición de la vista previa: «ya está aplicado», sin nuevo `PUT`.
7. Una huella antigua fue rechazada con código 8 y no escribió nada.

No se provocaron conflictos de versión ni timeouts reales. No se hizo checkout ni pedido.

La prueba de un producto queda cerrada. Cualquier nueva escritura requiere una nueva vista previa,
una nueva huella y una nueva confirmación explícita.
