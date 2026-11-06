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

Nunca se reduce ni se elimina una línea del carrito. Los productos ajenos a la lista se muestran
como preservados y no se incluyen en el cuerpo de una futura escritura.

## 3. Vista previa

La propuesta devuelve, por producto:

- nombre y formato;
- cantidad pendiente en Gordi's (envases/unidades de venta);
- cantidad existente en Mercadona;
- cantidad final propuesta;
- estado `add`, `increase`, `covered` o `pending`;
- precio actual y precio de catálogo, si cambia;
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

**268 pruebas del proyecto correctas** y compilación correcta.

## 5. Semana real pendiente

No se ha generado una propuesta con una semana real porque el CLI de Node no tiene una sesión
de Gordi's y la consulta administrativa de la base de datos devolvió `42501 permission denied`.
No se ha usado la clave privilegiada para leer datos del hogar ni se ha inventado una semana.

Para completar la entrega hay que identificar la semana (por ejemplo, «2–8 de noviembre») y
obtener un snapshot autenticado de la lista. Opciones mínimas:

- que la persona indique la semana y exporte desde la app el estado de esa lista; o
- ejecutar la comparación en un entorno con una sesión autenticada de Gordi's, sin poner la
  sesión en el navegador ni en Git.

Hasta entonces, la vista previa solo está validada con fixtures.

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
