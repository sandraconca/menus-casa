# Integración con el carrito de Mercadona — prueba de lectura

**Fecha:** 6 de noviembre de 2026  
**Alcance:** prueba pequeña de conexión y lectura. No hay escritura, sincronización, pedidos ni checkout.  
**Estado:** lectura real completada y una escritura controlada de un único producto ejecutada con
confirmación explícita. La tienda no ofrece productos al peso, así que esa variante queda documentada
como no disponible.

## 1. Qué se ha comprobado

Se revisaron estas referencias no oficiales:

- [juanrubio/mercadona-cli](https://github.com/juanrubio/mercadona-cli) — licencia ISC.
- [ALArvi019/mercadona-cart-bridge](https://github.com/ALArvi019/mercadona-cart-bridge) — licencia MIT.
- [datania/mercadona-catalog](https://github.com/datania/mercadona-catalog) — licencia MIT.

No se ha instalado ninguno de esos proyectos ni se ha copiado su implementación. El adaptador
es propio y mínimo, para poder trasladarlo después a un servicio sin React.

Comprobaciones directas contra el servidor, sin credenciales:

| Petición | Resultado |
|---|---|
| `OPTIONS /api/auth/tokens/` | `200`; el esquema admite `refresh_token`, `username` y `password` |
| `GET /api/customers/<uuid-ficticio>/cart/` sin token | `401` |
| `OPTIONS /api/customers/<uuid-ficticio>/cart/` sin token | `401` |

Esto confirma que el carrito es privado y que el endpoint de renovación existe, pero **no
confirma** la forma exacta del JSON de un carrito real ni el significado de sus cantidades.

## 2. Autenticación

La web oficial exige un CAPTCHA en el login. **No se automatiza ni se intenta eludir.** La
persona inicia sesión manualmente en `https://tienda.mercadona.es` y obtenemos una sesión ya
creada.

La vía elegida para esta prueba es el `refresh_token`:

- evita guardar la contraseña;
- permite renovar el acceso sin volver a resolver el CAPTCHA;
- según las referencias, dura meses y **rota en cada renovación**;
- el token da acceso completo a la cuenta: se trata como una contraseña.

El adaptador hace una única renovación al arrancar:

```text
POST https://tienda.mercadona.es/api/auth/tokens/
{"refresh_token": "<token local>"}
```

y después una única lectura:

```text
GET https://tienda.mercadona.es/api/customers/<customer_id>/cart/
```

No hay ningún método `PUT`, `POST` al carrito, `DELETE` ni endpoint de pedidos en el código.

## 3. Configurar la sesión en tu ordenador

### Paso 1 — Obtener el refresh token en la web oficial

1. Entra en `https://tienda.mercadona.es` y haz login manualmente.
2. Abre las herramientas de desarrollo del navegador → **Red / Network**.
3. Filtra por `tokens` y recarga la página (si no aparece, cierra sesión y vuelve a entrar).
4. Abre la petición `auth/tokens/` y, en la respuesta JSON, busca `refresh_token`.
5. Si no aparece ahí, revisa en **Application → Local Storage → `MO-user`** si existe un
   `refresh_token` dentro del objeto de sesión. No copies el `access_token` si puedes evitar
   hacerlo.

No pegues el token en el chat, en un issue, en una captura ni en un mensaje.

### Paso 2 — Guardarlo solo en local

En la raíz del proyecto:

```powershell
Copy-Item scripts/mercadona/session.example.json scripts/mercadona/.session.json
notepad scripts/mercadona/.session.json
```

Sustituye el valor ficticio por el token real y guarda. El archivo
`scripts/mercadona/.session.json` ya está excluido de Git.

Si quieres restringir permisos en Windows:

```powershell
icacls scripts/mercadona/.session.json /inheritance:r /grant:r "$env:USERNAME:(R,W)"
```

No uses variables `VITE_*`: este archivo lo lee únicamente el comando de Node, nunca el
navegador. También se puede usar `MERCADONA_REFRESH_TOKEN` en el entorno local, pero el archivo
es más cómodo y evita que el token aparezca en el historial de la terminal.

### Paso 3 — Ejecutar la lectura

```powershell
npm run mercadona:cart
```

El comando muestra la sesión, hasta 20 líneas (límite configurable con
`npm run mercadona:cart -- --limit 5`) y el total solo si la respuesta trae un campo reconocible.
No guarda el carrito ni envía datos a ningún servidor propio.

Códigos de salida:

| Código | Significado |
|---|---|
| `0` | Lectura correcta |
| `2` | Falta configuración o el archivo no es válido |
| `3` | Sesión caducada o rechazada |
| `4` | Acceso denegado |
| `5` | Demasiadas peticiones |
| `6` | Respuesta inesperada o error de red |

Si el token rota, el adaptador guarda el nuevo en el mismo `.session.json` con permisos
restringidos. No lo imprime. Si se pierde el archivo, hay que volver a obtener el token.

## 4. Qué muestra y qué no

La salida incluye, por cada línea:

- nombre del producto;
- identificador de producto;
- `quantity` tal como la devuelve la API;
- una etiqueta explícita: **unidad de venta** (pieza, pack o bandeja, según el producto).

No se traduce `quantity` a kilos ni litros: las muestras confirman que es la cantidad de
unidades de venta. Tampoco se calcula un importe por línea. El total solo se muestra si aparece
como `summary.total`, `summary.total_price` o `total`; en caso contrario se indica que no está
disponible. Esto evita inventar equivalencias o precios.

## 5. Resultados de esta entrega

- Adaptador Node aislado de React: `scripts/mercadona/client.mjs`.
- Comando de diagnóstico: `scripts/mercadona/read-cart.mjs`.
- Ejemplo sin secretos: `scripts/mercadona/session.example.json`.
- Sesión real excluida de Git: `scripts/mercadona/.session.json`.
- Pruebas ficticias: `scripts/mercadona/client.test.mjs`.
- **239 pruebas del proyecto correctas** y compilación correcta.
- Probado sin credenciales: el comando detecta la falta de configuración y no hace ninguna
  petición.
- **Primera lectura real (6/11/2026):** la sesión fue válida y el carrito respondió con
  `lines: []`, `products_count: 0` y `summary.total: 0`. Las claves de nivel superior fueron
  `id`, `lines`, `open_order_id`, `products_count`, `summary` y `version`. No se mostró ni se
  guardó ningún dato personal del carrito.
- La segunda ejecución también fue válida, lo que confirma que el refresh token rotado se
  guardó correctamente en el archivo local.
- **Segunda lectura, ya con tres artículos añadidos manualmente por la usuaria:** la API
  devolvió exactamente esos tres productos, con `quantity: 1` en cada uno:
  - cerveza en pack de 6 (`total_units: 6`), `unit_price: 4.20`;
  - noodles en pack de 4 (`total_units: 4`), `unit_price: 1.70`;
  - pasta fresca en bandeja de 200 g, `unit_price: 1.85`.
- El total de la respuesta fue `7.75`, que coincide exactamente con `4.20 + 1.70 + 1.85`.
  Para esta muestra, `quantity` se comporta como **unidades de envase/pack**, no como número
  de unidades físicas: un pack de 6 cervezas tiene `quantity: 1`.
- Un producto del carrito (`15265`) devolvió `404` en la consulta pública de producto, aunque
  seguía apareciendo correctamente en el carrito. La copia pública del catálogo no es, por
  tanto, una fuente completa para validar todos los artículos del carrito.
- **Tercera lectura, con fruta añadida:** aparecieron manzana roja (`quantity: 2`,
  `unit_price: 0.40`) y plátano de Canarias (`quantity: 1`, `unit_price: 0.49`). Ambos son
  productos **por pieza** (`packaging: "Pieza"`), no por peso. El total pasó a `9.04`, que
  coincide con `0.40 × 2 + 0.49 + 4.20 + 1.70 + 1.85`.
- Por tanto, en todas las muestras observadas `quantity` es el **número de unidades de venta**
  (piezas, packs o bandejas), no kilos ni litros. `unit_price` es el precio de esa unidad de
  venta y el total es la suma de `quantity × unit_price`.

### Muestra por peso: no disponible

La usuaria confirmó que **en su tienda no se vende nada al peso, solo por unidades**. Por eso
no se puede obtener una muestra de producto por kg/l y esa comprobación no se puede completar.
No es un fallo de la integración: simplemente no existe el caso en este almacén.

Se cierra la prueba con lo observado: envases, packs y fruta por pieza. Si en el futuro la
cuenta cambia de almacén o aparece un producto por peso, habría que repetir la lectura.

La moneda del total no viene etiquetada en la respuesta. En esta muestra los importes
coinciden con los precios de la web en euros, pero el adaptador seguirá sin afirmar la moneda
hasta confirmarlo con más datos.

## 6. Escritura controlada de un producto

La documentación de referencia coincide en que **no existe un endpoint para modificar una sola
línea**. La escritura sería un `PUT` que reemplaza el carrito completo:

1. leer el carrito y guardar su `version` y todas las líneas;
2. calcular el cambio de **un único producto**;
3. mostrar antes el diff exacto: líneas añadidas, modificadas y eliminadas;
4. conservar las líneas existentes, sus cantidades y sus `sources`;
5. enviar el carrito completo con la `version` leída;
6. si hay conflicto de versión, releer y reintentar un número limitado de veces;
7. no enviar nunca una lista vacía salvo petición explícita;
8. serializar las escrituras para evitar dobles pulsaciones y duplicados;
9. no tocar checkout, pago ni creación de pedidos.

Antes de implementarlo habrá que decidir cómo se representa la idempotencia de una operación y
cómo se evita que dos personas de la misma cuenta se pisen. **No se implementa en esta fase.**

El plan detallado, incluidos el diff previo, la idempotencia y los conflictos de versión, está en
[plan-escritura-carrito-mercadona.md](plan-escritura-carrito-mercadona.md).

La comparación entre la compra pendiente de Gordi's y el carrito, y la arquitectura mínima para
la nube, están en [mercadona-propuesta.md](mercadona-propuesta.md).

## 7. Fase 2: escritura de un producto

### Implementado

- `scripts/mercadona/write-cart.mjs`: planificación pura, validación de cantidad final, cuerpo
  completo del carrito, huella de la propuesta, `PUT` único y verificación posterior.
- `scripts/mercadona/set-cart-item.mjs`: **vista previa por defecto**. Para aplicar hacen falta
  `--apply` y la huella exacta de la propuesta; no hay escritura por accidente.
- La cantidad es siempre **final**, no un incremento. Si ya está aplicada, no se envía nada.
- La propuesta se vincula a cuenta, carrito, versión, producto y cantidad final mediante una
  huella. Antes del `PUT` se relee el carrito y se vuelve a comprobar la huella.
- Se conservan todas las líneas y sus `sources`; se detiene si hay un pedido abierto, si el
  producto no es de envase fijo o si la cantidad no es un entero positivo.
- Se permite añadir a un carrito vacío, pero nunca se envía un carrito vacío ni se elimina una
  línea existente.
- No hay reintentos automáticos. Un `400` solo se trata como conflicto si el error concreto
  menciona la versión; un timeout se verifica con una lectura y, si es ambiguo, se informa.
- Hay un bloqueo local para impedir dos procesos simultáneos. No sustituye al control de
  versión del servidor.

### Probado con datos ficticios

- **272 pruebas del proyecto correctas** (incluidas las nuevas pruebas de escritura y propuesta) y
  compilación correcta.
- Se cubren: cantidad final, no-op idempotente, carrito vacío, conservación de líneas y
  `sources`, rechazo de producto por pieza, pedido abierto, versiones inválidas, líneas
  duplicadas, conflicto frente a validación, timeout ambiguo y verificación posterior.
- No se ha usado el token real en ninguna prueba.

### Verificado contra Mercadona

- Lectura real de solo lectura con 5 productos y total coincidente.
- Vista previa real ejecutada el 6/11/2026 sobre el carrito con versión 7:
  - producto: **producto de prueba** (envase fijo);
  - cantidad actual: 1 unidad de venta;
  - cantidad final propuesta: 2 unidades de venta;
  - huella de esa propuesta: `f48cd60bf8479f64`.
- **Aplicación real confirmada el 6/11/2026:** se envió un único `PUT` con la huella anterior.
  La lectura posterior confirmó:
  - El producto de prueba pasó de 1 a 2 unidades de venta;
  - las otras cuatro líneas conservaron sus identificadores, cantidades y `sources`;
  - la versión pasó de 7 a 8;
  - el total pasó de X,XX a X,XX.
- Una nueva vista previa con cantidad final 2 devolvió **«ya está aplicado»**, sin enviar otro
  `PUT`. Una tentativa con la huella antigua fue rechazada con código 8 y no escribió nada.
- No se hizo checkout, pedido ni pago. No hubo reintentos.

### Pendiente

- Observar el comportamiento real de un conflicto de versión o de un timeout; no se han
  provocado en esta prueba.
- Decidir la política de concurrencia con la app oficial antes de generalizar.
- No se ha probado la escritura desde la interfaz ni la sincronización automática, y no se
  implementarán en esta fase.

## 8. Licencias y límites

| Proyecto | Licencia | Uso en esta entrega |
|---|---|---|
| `juanrubio/mercadona-cli` | ISC | Solo lectura de documentación |
| `ALArvi019/mercadona-cart-bridge` | MIT | Solo lectura de documentación |
| `datania/mercadona-catalog` | MIT | Solo lectura de documentación |

La API es privada, no oficial y puede cambiar. Esta prueba es de uso doméstico con una cuenta
propia y autorizada. No se debe convertir en un scraper ni en un servicio de terceros.

## 9. Dudas pendientes

- `summary.total` se ha confirmado con tres lecturas y coincide con la suma de las líneas.
- En envases, packs y fruta por pieza, `quantity` es unidades de venta. **No hay productos por
  peso en esta tienda**, así que ese caso no se puede verificar aquí.
- El `customer_id` de la renovación funcionó para leer el carrito en todas las pruebas.
- No se ha aislado si el servidor exige `X-Customer-Device-Id` o lo ignora; se envía siempre.
- La rotación del token se ha confirmado; no se ha probado si el token anterior sigue valiendo.
- Queda por definir el código de conflicto de `version` y el control de concurrencia para una
  futura escritura.
- No se ha probado qué ocurre si se abre la app oficial mientras se lee; la escritura queda
  fuera de esta fase.

La prueba de lectura se considera cerrada con estas limitaciones. No se ha modificado el
carrito.
