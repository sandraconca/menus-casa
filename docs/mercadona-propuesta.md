# Propuesta de carrito de Mercadona a partir de Gordi's

**Estado:** comparación y vista previa implementadas y probadas con datos ficticios.  
**No se ha ejecutado ningún `PUT` en esta fase.**  
**Semana real:** pendiente de identificar de forma segura (ver final).

## 1. Lógica reutilizada

`src/shopping/mercadona-proposal.ts` no calcula la compra desde cero. Construye las necesidades
pendientes y llama a `purchaseFor`, la misma función que usa la pantalla de Compra:

1. descarta líneas excluidas;
2. descarta básicos no pedidos;
3. descarta líneas ya marcadas como compradas;
4. conserva «Ya tengo» y las cantidades pendientes de `lineOf`;
5. pasa las cantidades manuales, equivalencias y extras;
6. agrupa por producto antes de redondear, incluyendo las aportaciones de extras.

Los extras ya comprados se excluyen con `boughtExtraIds`; no se crea una segunda lógica de
compra ni se leen cantidades de los textos de la interfaz.

## 2. Regla de comparación

Para cada producto de la compra pendiente:

| Situación | Propuesta |
|---|---|
| Necesito 2, hay 0 | Añadir 2 |
| Necesito 2, hay 1 | Aumentar a 2 |
| Necesito 2, hay 2 | Ya cubierto |
| Necesito 2, hay 3 | Conservar 3 |
| Producto sin asociación, formato dudoso o unidad incompatible | Pendiente; no se toca |

Nunca se reduce ni se elimina una línea del carrito. Los productos ajenos a la lista pueden quedar
fuera del resumen de cambios, pero **deben conservarse en el cuerpo completo del futuro `PUT`** con
sus identificadores, cantidades y `sources`. La vista previa no es el cuerpo de escritura y no se
debe confundir con él.

## 3. Vista previa

La propuesta devuelve, por producto:

- nombre y formato;
- cantidad pendiente en Gordi's (envases/unidades de venta);
- cantidad existente en Mercadona;
- cantidad final propuesta;
- estado `add`, `increase`, `covered` o `pending`;
- precio del carrito y precio actual validado de Mercadona, si cambia;
- motivo cuando queda pendiente.

También devuelve:

- productos ajenos conservados;
- cambios de precio detectados;
- total actual y total propuesto, si se puede calcular;
- marca `partial` si hay pendientes o precios desconocidos;
- una huella que incluye cuenta, carrito, versión, semana, lista, decisiones, extras,
  manuales, equivalencias y líneas del carrito.

Cualquier cambio en esos datos invalida la huella. La propuesta no marca nada como comprado y
no distingue «enviado» de «comprado»: enviar a Mercadona será una acción separada.

## 4. Pruebas ficticias

`src/shopping/mercadona-proposal.test.ts` cubre:

- necesito 2 / hay 1 → aumentar;
- necesito 2 / hay 2 → cubierto;
- necesito 2 / hay 3 → conservar 3;
- necesito 2 / hay 0 → añadir;
- producto ya comprado → excluido;
- básico no pedido y artículo quitado → excluidos;
- ingrediente sin producto → pendiente;
- formato a granel sin unidad de venta → pendiente;
- extra pendiente incluido sin duplicar;
- extra ya comprado excluido;
- cambio de precio y total actualizado;
- cambios de semana, lista, versión y líneas del carrito → huellas distintas.

**277 pruebas del proyecto correctas** y compilación correcta.

## 5. Exportación autenticada y comparación real

La app incorpora una página **solo de desarrollo**:

```text
http://localhost:5173/dev/exportar?w=AAAA-MM-DD
```

Usa la sesión normal del usuario y las políticas RLS. Descarga un JSON con la semana, la lista,
necesidades, decisiones, productos importados, cantidades manuales, equivalencias y extras.
No incluye tokens, cookies, claves ni el identificador del hogar. Sí incluye información privada
de la compra; el archivo real debe quedar fuera de Git.

Para generar la comparación, guarda el archivo fuera del repositorio o en
`scripts/mercadona/.snapshot.json` (ignorado) y ejecuta:

```powershell
npm run mercadona:compare -- --file "C:\ruta\gordi-compra-2026-11-02.json"
```

El comando:

1. lee el snapshot local;
2. abre la sesión de Mercadona ya configurada;
3. consulta la ficha actual de cada producto seleccionado, incluido el que no está en el carrito;
4. adapta la ficha con el mismo adaptador del catálogo;
5. excluye los productos no disponibles o con formato actual distinto;
6. llama a `buildMercadonaProposal` con los precios actuales, no con los importados;
7. muestra el resumen y no escribe nada.

Para aplicar las líneas validadas de la propuesta hay un comando separado, también con vista
previa por defecto:

```powershell
npm run mercadona:apply -- --file "C:\ruta\gordi-compra-2026-11-02.json"
```

Solo con `--apply --confirm <huella>` envía un único `PUT`. El cuerpo parte de **todas** las
líneas del carrito actual, incluidas las ajenas, y solo añade o aumenta las líneas `add`/`increase`
validadas. Las líneas pendientes no se envían y se indica que la aplicación es parcial. Antes del
`PUT` se vuelve a leer el carrito; si cambió la versión o la huella, no se aplica el cuerpo antiguo.
No hay reintentos automáticos.

El precio actual es `price_instructions.unit_price` de la ficha actual. El precio importado del
snapshot solo se usa para el cálculo de envases; nunca se presenta como precio actual. Si la
ficha actual no se puede leer, el producto queda pendiente y el total es incompleto.

### Primera propuesta real (2–8 de noviembre de 2026)

Se exportó la lista real desde la app y se comparó con el carrito actual:

- **43 necesidades** de recetas.
- **23 decisiones** guardadas, todas con producto asociado.
- De esas 23: **6 marcadas como compradas** y **1 quitada**.
- **2 cantidades manuales**, **0 equivalencias revisadas** y **1 extra de texto** («Cereales»)
  sin producto de Mercadona.
- **5 productos ajenos** en el carrito, todos conservados.
- Carrito: versión 8, total actual X,XX €.

Resultado: **5 añadir · 0 aumentar · 0 cubiertos en Mercadona · 27 pendientes**.
Total propuesto: **X,XX €** (X,XX € actuales + X,XX € de las cinco altas). Propuesta **parcial**.

Se añadirían, con la ficha actual validada:

- Chorizo dulce extra Hacendado, pieza de 0,28 kg, 2,49 €;
- Queso feta mezcla Hacendado en dados, tarrina de 0,37 kg, 2,40 €;
- Queso rallado mozzarella pizza-Roma Hacendado, paquete de 0,2 kg, 1,60 €;
- Queso roquefort de oveja Hacendado, pieza de 0,1 kg, 1,95 €;
- Tomates cherry, bandeja de 0,5 kg, 2,20 €.

Los 27 pendientes se reparten entre ingredientes sin producto, equivalencias revisadas ausentes,
formatos actuales distintos y una ficha que no se pudo consultar. No se eligen sustitutos
automáticamente. Los 6 productos comprados no se envían de nuevo; el producto quitado tampoco.

Los productos del carrito ajenos a la lista siguen en el carrito y se conservarán en el cuerpo
completo de cualquier escritura futura, aunque no aparezcan como cambios en el resumen.

### Aplicación real confirmada

La propuesta de las cinco altas se aplicó después con un único `PUT` confirmado:

- versión 8 → **9**;
- 10 líneas finales: las 5 existentes conservadas y las 5 altas;
- total del carrito: **X,XX €**;
- verificación posterior correcta;
- una nueva vista previa devolvió **0 añadir, 0 aumentar, 5 cubiertos**, sin otro `PUT`.

Los 27 pendientes siguen fuera de Mercadona. No se marcó nada como comprado en Gordi's, no se
creó ningún pedido y no se hizo checkout.

## 6. Arquitectura mínima para la nube y «Enviar a Mercadona»

La conexión no debe vivir en el navegador.

```text
Móvil A ─┐
         ├─ Supabase Auth (JWT del hogar)
Móvil B ─┘
              │
              ▼
     Edge Function / servicio Node
       - valida el JWT y el hogar
       - lee la semana y la lista con RLS
       - lee el carrito con la sesión de Mercadona
       - calcula la propuesta con purchaseFor + buildMercadonaProposal
       - aplica o rechaza una operación
              │
              ├─ Mercadona API (solo servidor)
              └─ Postgres (propuestas/operaciones)
```

### Credenciales

- El `refresh_token` de Mercadona se guarda cifrado por hogar en el servidor, nunca se envía al
  navegador ni se expone en `VITE_*`.
- La clave de servicio solo existe en el servicio; el navegador usa el JWT del usuario.
- La rotación del token se persiste en servidor y se audita sin registrar el valor.

### Operaciones simultáneas

- La propuesta se guarda con `household_id`, `list_id`, `week_start`, `cart_id`, `version`,
  `fingerprint` y un identificador de operación.
- Al aplicar, el servidor vuelve a leer lista y carrito y compara la huella con la aprobada.
- La escritura del carrito se serializa por hogar con un lock en base de datos o una operación
  con clave única; no se usa el archivo `.lock` local.
- Si la versión cambió, se rechaza y se muestra una propuesta nueva; no se reintenta a ciegas.
- Una clave de idempotencia de operación evita duplicar una solicitud repetida.
- «Enviado» y «comprado» son estados distintos; el primero no altera las marcas de Gordi's.

### «Enviar a Mercadona» dentro de Gordi's

1. La pantalla muestra la propuesta y su huella.
2. El botón solo aparece si la propuesta no es parcial y la sesión está conectada.
3. El servidor recibe `operationId + fingerprint`, relee todo y aplica un único `PUT`.
4. La UI muestra el resultado verificado; nunca marca comprado ni crea pedidos.

No hay tablas nuevas ni botón implementados en esta fase.
