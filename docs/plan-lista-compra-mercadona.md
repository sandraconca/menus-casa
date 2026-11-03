# Plan de implementación: lista de la compra semanal con catálogo de Mercadona

Fecha: 3 de noviembre de 2026. Proyecto: Menú para dos (`D:\COMIDA`).

Documento para entregar al agente implementador. Este archivo define el trabajo; su creación no implica haber implementado, desplegado ni probado la integración.

## 1. Resultado esperado y alcance

Desde una semana guardada, generar una lista compartida entre los miembros del hogar que permita:

1. Recoger los ingredientes de comidas y cenas planificadas, incluidos acompañamientos, excluyendo comidas fuera y huecos libres.
2. Sumar cantidades compatibles y descontar lo indicado como «Ya tengo».
3. Elegir productos de Mercadona y recordar las preferencias del hogar.
4. Convertir necesidades en paquetes o unidades de compra.
5. Editar la lista, agruparla por secciones y mostrar un coste estimado.

Esta entrega NO incluye iniciar sesión en Mercadona, escribir listas en su cuenta, añadir al carrito, realizar pedidos ni pagar. La lista reside en Menú para dos. El catálogo externo aporta productos; no aporta las recetas de nuestros platos.

La primera versión debe funcionar sin conexión a una cuenta de Mercadona y seguir mostrando los ingredientes aunque falle el catálogo. No requiere IA, embeddings ni servicios de pago para asociar productos.

## 2. Punto de partida verificado

Leer `CLAUDE.md`, `docs/especificacion.md` y el código vigente antes de implementar. Comprobar cambios posteriores a este documento.

- Stack: React, TypeScript, Vite, Tailwind, Supabase y Vitest.
- `src/pages/Semana.tsx` ya implementa la semana. Reutilizar la carga y persistencia de `src/lib/menus.ts` y estudiar `src/lib/useWeek.ts`; no regenerar el menú para obtener la compra.
- `dishes` guarda clasificación e ingrediente principal, sin composición completa ni cantidades.
- `weekly_menus` y `menu_slots` guardan el menú. Los estados de hueco son `planificado`, `fuera` y `libre`.
- La migración `0007_side_dishes_max_main.sql` añadió `dishes.role` y `menu_slots.side_dish_id`. Los acompañamientos deben participar en la compra.
- La migración `0009_realtime.sql` añadió sincronización de menús. Extender el patrón a los datos compartidos de compra.
- `docs/prompts-fases.md` plantea una fase 3 «sin cantidades». Para esta ampliación, el requisito actual del usuario incorpora cantidades, paquetes y coste: ese alcance anterior queda superado en estos aspectos. Actualizar la documentación al implementar.
- Mantener el generador de menús independiente de la compra y de las llamadas de red.

No tocar migraciones ya aplicadas. La siguiente numeración observada es `0010`; verificar cuál está libre al comenzar. No sobrescribir trabajo existente ni cambiar las reglas del menú.

## 3. Fuentes externas y uso concreto

Referencias consultadas para preparar el plan; volver a comprobar su estado al implementar:

| Fuente | Uso en este trabajo |
| --- | --- |
| [datania/mercadona-catalog](https://github.com/datania/mercadona-catalog) | Referencia principal para obtener y almacenar el catálogo. |
| [Documentación de endpoints](https://github.com/datania/mercadona-catalog/blob/main/api.md) | Lectura de categorías/productos y contexto de código postal/almacén. Es documentación no oficial, con observaciones fechadas en febrero de 2026. |
| [Descargador mercadona.py](https://github.com/datania/mercadona-catalog/blob/main/mercadona.py) | Referencia para recorrer categorías y descargar fichas con pausas, límites y reintentos. |
| [Dataset del catálogo](https://huggingface.co/datasets/datania/mercadona-catalog) | Posible fuente inicial de una copia del catálogo; validar fecha, estructura y cobertura antes de usarla. |
| [juanrubio/mercadona-cli](https://github.com/juanrubio/mercadona-cli) | Referencia separada para una posible fase futura de carrito. No instalarlo ni usar autenticación o comandos de carrito en esta entrega. |

La documentación de datania describe consultas de categorías y de producto por identificador. No asumir un endpoint general de búsqueda: construir la búsqueda sobre el catálogo importado. La existencia de esas rutas no constituye una API oficial con garantía de continuidad.

Antes de reutilizar código, comprobar su licencia, registrar el commit utilizado y conservar las atribuciones necesarias. Preferir un adaptador pequeño propio a incorporar repositorios completos como dependencias.

### Prueba inicial del catálogo

Antes de cerrar el esquema del adaptador, inspeccionar una muestra real: producto por peso fijo, multipack, huevos por unidades, líquido, conserva con peso escurrido y fresco de peso variable.

Documentar qué campos reales permiten obtener identificador, nombre, categoría, enlace, imagen, precio de venta, precio por medida, formato, contenido y disponibilidad. No inventar nombres de campos ni deducir que el precio por kilo es el precio del paquete.

La muestra de fichas no se verificó durante la creación de este documento: es un entregable de la fase 0. Guardar ejemplos pequeños y sin datos personales para probar el adaptador sin red.

Si la fuente no aporta almacén, fecha o disponibilidad, conservar ese dato como desconocido. No atribuirle automáticamente el código postal del hogar ni presentarla como stock en tiempo real.

## 4. Decisiones funcionales de la primera versión

### Ingredientes, raciones y variantes

- Cada plato y acompañamiento tendrá ingredientes con cantidad y unidad para un número explícito de raciones base.
- Valor inicial propuesto: 2 raciones base por plato y 2 comensales por lista semanal, editables. Usar ese valor como predeterminado, no como dato nutricional validado.
- Escalado: `cantidad_por_plato × comensales_lista / raciones_base` por cada aparición en el menú.
- No deducir todos los ingredientes desde `main_ingredient`, etiquetas o nombre. No rellenar cantidades ficticias en platos existentes.
- Distinguir ingredientes diferentes: tomate fresco/frito/triturado; lenteja seca/cocida; arroz seco/cocido. Los alias sirven para buscar el mismo ingrediente, no para fusionar alimentos distintos.
- Resolver platos ambiguos, por ejemplo «Lasaña de carne picada o atún», antes de calcular una compra completa. Para el MVP, permitir fijar una composición por plato; si ambas versiones se usan, crear platos separados conservando el historial anterior.
- Un plato sin composición revisada o con cantidades pendientes genera un aviso visible. Puede producirse una lista parcial, pero nunca mostrarla como completa.
- Aceite, sal y especias también pueden ser ingredientes. Una cantidad «al gusto» queda pendiente de revisión manual; no convertirla en cero.

### Unidades y cálculos

- Unidades de entrada: g, kg, ml, l y unidad. Normalizar internamente a g, ml y unidad.
- Sumar solo cantidades del mismo ingrediente y dimensión compatible.
- No convertir g a ml, piezas a gramos, peso seco a cocido o neto a escurrido sin una equivalencia explícita y revisada.
- Para ingredientes contados en piezas y vendidos por peso, permitir una equivalencia específica o una elección manual de compra.
- Validar cantidades finitas y no negativas; raciones, tamaños de envase y factores de conversión deben ser positivos. Evitar errores decimales que añadan un paquete de más.

### «Ya tengo» y «Comprado» son distintos

- «Ya tengo» descuenta una cantidad del ingrediente en esta lista. Permitir tanto introducir cantidad parcial como cubrir toda la necesidad actual.
- Guardar la cantidad cubierta al marcar «Tengo todo». Si aumenta la necesidad al actualizar el menú, la diferencia vuelve a quedar pendiente; no ocultarla automáticamente.
- `pendiente = máximo(0, necesario − ya_tengo)`.
- Esta versión no mantiene un inventario permanente ni descuenta existencias entre semanas. Explicar que «Ya tengo» se refiere a la lista actual.
- «Comprado» es una marca de seguimiento del artículo que se comprará. No equivale a «Ya tengo» ni genera inventario.

### Producto elegido y envases

- El hogar elige un producto por ingrediente y puede recordar esa elección para futuras listas.
- Aplicar la preferencia guardada si sigue disponible en el catálogo relevante; si desaparece o consta no disponible, pedir una alternativa. La disponibilidad desconocida se muestra como tal.
- Distinguir «Cambiar solo en esta lista» de «Guardar como habitual».
- El contenido utilizable de un envase debe corresponder a la dimensión del ingrediente: unidades, volumen, peso neto o escurrido según proceda.
- Para envases de contenido fijo: `envases = techo(pendiente / contenido_utilizable_por_envase)`.
- Si varios ingredientes apuntan al mismo producto, agregar primero sus necesidades convertidas a la misma base de compra y redondear después. Mantener el desglose de origen. No fusionar si las conversiones son incompatibles o están pendientes.
- Multipacks: usar el contenido total utilizable por unidad de venta, sin contar dos veces el número de paquetes interiores.
- Frescos de peso variable: separar el cálculo por peso y los pasos mínimos de venta del cálculo de paquetes fijos. Si faltan datos, permitir selección manual y marcar el coste como orientativo o desconocido.
- Mostrar necesidad, cantidad ya disponible, compra propuesta y sobrante previsto. Si el usuario reduce la compra por debajo de lo necesario, permitirlo mostrando la diferencia.

### Coste

- Envase fijo: cantidad final de envases por precio del envase. Venta por peso: cantidad de compra por precio de la medida correspondiente.
- Calcular importes con decimales controlados; mostrar euros con formato español.
- El total estimado incluye los artículos previstos para comprar, estén o no marcados «Comprado»; se puede mostrar además un subtotal pendiente.
- Una línea sin precio no cuesta cero: indicar cuántas líneas carecen de precio y presentar el subtotal conocido como estimación incompleta.
- Mostrar fecha de consulta/copia del catálogo y contexto de almacén si se conoce. El total no incluye envío ni otros costes del pedido.

## 5. Modelo de datos propuesto

Afinar nombres y restricciones con el esquema vigente. Conservar por separado los datos calculados y las decisiones manuales; no almacenar la lista entera como un único JSON editable que un móvil pueda sobrescribir con datos antiguos.

| Entidad | Información mínima |
| --- | --- |
| `ingredients` | `id`, `household_id`, nombre, nombre normalizado, sección, unidad base y alias opcionales. |
| Extensión de `dishes` | Raciones base y estado de revisión de ingredientes; los platos anteriores empiezan pendientes. |
| `dish_ingredients` | `household_id`, plato, ingrediente, cantidad nullable, unidad y nota. Unicidad por plato/ingrediente cuando las unidades sean compatibles. |
| `shopping_lists` | `id`, `household_id`, `menu_id`, comensales, revisión, firma de los datos de origen, fecha de cálculo y actualización. Una lista por menú para el MVP. |
| `shopping_list_ingredients` | Lista, ingrediente, necesidad calculada, unidad, cantidad «ya tengo», ajuste manual de necesidad y procedencia por hueco/plato. |
| `ingredient_product_preferences` | Hogar, ingrediente, proveedor, identificador del producto y equivalencia revisada cuando haga falta. |
| `shopping_list_items` | Artículos finales: producto o línea manual, sección, cantidad propuesta, cantidad manual opcional, comprado/excluido, precio/formato capturados y revisión. |
| Relación de asignación | Relaciona necesidades de ingredientes con artículos finales y sus conversiones. Permite varios ingredientes por producto sin duplicar la compra. |
| `retailer_products` | Copia normalizada del catálogo: hogar, proveedor, producto, contexto de almacén, nombre, categoría, enlace, formato, contenido, precios, disponibilidad nullable y fechas de fuente/consulta. |

Para mantener las convenciones actuales, empezar con caché de catálogo por hogar y `household_id` en todas las tablas nuevas, incluidas las relaciones. Descargar una vez por contexto y reutilizar resultados; no repetir descargas por ingrediente o por apertura de pantalla. No crear una infraestructura global multiusuario en esta primera versión.

Requisitos de persistencia:

- Políticas RLS con `is_member`, permisos de tabla y relaciones que impidan referenciar platos, listas o ingredientes de otro hogar. Filtrar en React no sustituye las restricciones de base de datos.
- Restringir la escritura de la caché importada al proceso autorizado; revisar los permisos por defecto de `0003_grants.sql`. Los usuarios pueden guardar sus preferencias, pero no ejecutar una importación privilegiada desde el cliente.
- Unicidad de lista por menú y de preferencias por hogar/ingrediente/proveedor. Para contextos de almacén desconocidos, definir una clave estable y no depender de unicidad SQL con NULL.
- Guardados atómicos para recalcular una lista y sus relaciones. Usar revisión optimista para detectar cambios concurrentes y no perder casillas, cantidades ni elecciones del otro móvil.
- Si se usa una función SQL, mantener comprobación de pertenencia al hogar y permisos mínimos; no confiar en un `household_id` enviado por el cliente.
- Publicar las tablas pertinentes en Realtime, recuperar también los cambios al reconectar y limpiar suscripciones al cambiar de lista/hogar.

## 6. Arquitectura y obtención del catálogo

Separar tres piezas:

1. **Cálculo puro**, por ejemplo en `src/shopping/`: selección de huecos, escalado, normalización, agrupación, descuento, conversión y precios. Sin React, Supabase ni red.
2. **Persistencia y estado**, en módulos de `src/lib/`: carga y actualización de recetas/listas/preferencias, concurrencia y sincronización.
3. **Adaptador de catálogo**, que traduzca la fuente externa al modelo interno validado. No acoplar los componentes a respuestas crudas de Mercadona.

Ruta recomendada para el MVP: importar una copia validada del catálogo mediante un proceso administrativo y servir búsquedas desde Supabase. Se puede usar el dataset enlazado si sus archivos y condiciones sirven; si no, adaptar el descargador de datania con límites. No descargar miles de productos desde cada móvil.

El importador debe admitir fuente local descargada, contexto y fecha, validar registros, hacer altas/actualizaciones por clave y emitir un resumen de errores. No borrar la última copia válida por una descarga parcial. Marcar productos ausentes solo tras completar y validar una importación comparable del mismo contexto.

Las actualizaciones se inician manualmente en esta fase; la ejecución periódica queda opcional para después. No ejecutar una descarga completa dentro de una petición web breve ni añadir un cron como requisito del MVP.

Si se necesita consulta directa de fichas o resolución de almacén por código postal, usar una función de servidor pequeña, autenticada y limitada a operaciones de catálogo. Verificar primero la API y el alojamiento disponibles. No depender de CORS del sitio de Mercadona y no crear un proxy que acepte URLs arbitrarias. Manejar errores y límites de peticiones conservando la lista y la última copia válida.

Las claves privilegiadas quedan exclusivamente en el entorno del servidor/importador, nunca en variables `VITE_*`, repositorio, registros ni navegador. No se necesitan credenciales de cliente de Mercadona.

## 7. Flujo de pantallas y actualización

### Ficha del plato

Añadir bloque «Ingredientes para X raciones», con búsqueda/creación de ingredientes, cantidad, unidad y estado de revisión. Utilizarlo también para acompañamientos. Conservar la clasificación nutricional actual. Los CSV existentes siguen importándose sin borrar composiciones ya guardadas.

### Entrada desde Semana

Botón «Lista de la compra» para la semana visualizada. Reutilizar el menú guardado y su identificador; incluir todos sus huecos planificados con plato, aunque estén bloqueados o hayan pasado. No aplicar a la compra el filtro temporal usado para regenerar menús. Si no existe menú, ofrecer generarlo desde la pantalla habitual.

Mostrar las incidencias antes del cálculo: platos sin ingredientes, cantidades sin definir y variantes ambiguas. Permitir abrir la lista parcial con un aviso persistente y accesos para completar los datos.

### Pantalla de lista

- Semana, comensales, fecha de estimación y aviso de lista incompleta/desactualizada si procede.
- Secciones editables: fruta y verdura, carne y pescado, refrigerados, despensa, congelados y otros como valores iniciales. No prometer orden físico de pasillos de una tienda concreta.
- Por artículo: nombre, producto elegido, necesidad/origen consultables, formato de venta, cantidad final, importe y casilla «Comprado».
- Acciones: «Ya tengo», cambiar producto, editar cantidad, excluir/restaurar línea y añadir artículo manual. Una línea manual puede carecer de producto o precio.
- Buscador de productos con nombre, formato y precio. Abrir el enlace de producto cuando exista; no presentar ese enlace como una acción de añadir al carrito.
- Estados de carga, sin menú, lista vacía, error de catálogo, producto sin equivalencia, guardado fallido y desconexión. No afirmar que algo está guardado hasta confirmarlo; el MVP no necesita edición offline con resolución de conflictos.
- Mobile-first a 390 px, controles de al menos 44 px y estilo coherente con la app.

### Recalcular sin perder decisiones

Guardar una firma de los huecos, composiciones y raciones usados. Si cambian, mostrar «El menú o sus ingredientes han cambiado» y ofrecer «Actualizar lista». Las actualizaciones del catálogo se aplican mediante una acción explícita de actualizar estimación.

La actualización debe ser idempotente: repetirla con las mismas entradas no duplica artículos ni vuelve a descontar existencias. Recalcular siempre desde la necesidad original.

Conservar por identificadores estables las cantidades «Ya tengo», preferencias, líneas manuales, exclusiones y ajustes. Los ajustes manuales se guardan como valores absolutos y se muestran como tales; ofrecer «Usar cálculo automático» para eliminarlos.

Si una línea comprada aumenta su cantidad o cambia de producto/formato, quitar la marca de comprada y avisar. Si un ingrediente deja de estar en el menú, retirar su contribución, conservando líneas manuales y mostrando los cambios antes de confirmar. No reutilizar una equivalencia de envase tras un cambio incompatible de producto o formato.

Al recibir una edición concurrente, recargar y pedir revisar únicamente el conflicto real; no sobrescribir silenciosamente toda la lista. Si el menú cambia durante el recálculo, conservar la firma utilizada y señalar que el resultado necesita actualización.

## 8. Fases y entregables

### Fase 0 — Revisar proyecto y validar catálogo

- [ ] Verificar esquema, rutas, autenticación, acompañamientos y sincronización actuales.
- [ ] Inspeccionar la muestra real de productos descrita en la sección 3.
- [ ] Elegir fuente inicial y documentar campos, fecha, contexto y limitaciones.
- [ ] Crear ejemplos de prueba pequeños y especificar el modelo normalizado del adaptador.

Salida: contrato comprobado de catálogo y lista de datos que requieren intervención manual. Si la red falla, avanzar con recetas y cálculo local; no declarar terminada la integración con datos inventados.

### Fase 1 — Ingredientes y cantidades

- [ ] Crear migración aditiva con tablas, restricciones, RLS y permisos necesarios.
- [ ] Añadir editor de ingredientes/raciones a platos y acompañamientos.
- [ ] Permitir completar recetas existentes sin inventar cantidades; señalar las pendientes.
- [ ] Mantener compatibilidad con la edición e importación actuales.

Salida: recetas revisables y persistentes, aisladas por hogar.

### Fase 2 — Lista independiente del catálogo

- [ ] Implementar funciones puras para los pasos 1 y 2 y guardar procedencia.
- [ ] Implementar lista semanal con «Ya tengo», artículos manuales y estados parciales.
- [ ] Implementar actualización idempotente, revisión concurrente y sincronización.

Salida: lista útil de ingredientes aunque Mercadona no responda.

### Fase 3 — Catálogo y preferencias

- [ ] Implementar importador limitado y adaptador con validación, sin instalar herramientas de carrito.
- [ ] Incorporar búsqueda en la copia importada y elección de producto.
- [ ] Recordar preferencias por hogar y permitir elecciones solo para una lista.
- [ ] Tratar productos ausentes, disponibilidad desconocida y formato incompatible.

Salida: ingredientes asociados a productos reales de una fuente identificada.

### Fase 4 — Envases, coste y edición final

- [ ] Implementar conversión a envases y agrupación por producto antes del redondeo.
- [ ] Añadir revisión manual de casos sin equivalencia y de peso variable.
- [ ] Mostrar total conocido, líneas sin precio, sobrantes y fecha/contexto del catálogo.
- [ ] Completar agrupación por secciones, casillas y acceso desde Semana.

Salida: los cinco pasos solicitados disponibles desde móvil.

### Fase 5 — Verificación y entrega

- [ ] Ejecutar pruebas de cálculo, integración de datos y aislamiento entre hogares.
- [ ] Ejecutar `npm run test` y `npm run build`; documentar cualquier fallo previo o limitación real.
- [ ] Verificar visualmente a 390 px y comprobar cambios desde dos sesiones del mismo hogar.
- [ ] Actualizar la especificación y explicar en pasos cortos las migraciones y la importación del catálogo.
- [ ] Entregar relación de archivos, pruebas realizadas y tareas externas pendientes. No afirmar que una migración remota o despliegue se ha aplicado si solo se ha preparado.

No instalar nuevas dependencias sin seguir las instrucciones vigentes del proyecto. La implementación local no debe aplicar cambios remotos ni publicar por el mero hecho de leer este plan.

## 9. Casos de aceptación obligatorios

Usar precios y productos ficticios solo en pruebas, identificados como tales:

| Caso | Resultado esperado |
| --- | --- |
| Huecos planificados, fuera y libres | Solo contribuyen los planificados con plato; un acompañamiento seleccionado también contribuye. |
| Plato repetido en dos huecos | Se cuentan ambas apariciones; no deduplicar por identificador de plato. |
| Ingrediente en plato y acompañamiento | Sumar ambas aportaciones y conservar su procedencia. |
| Receta de 4 raciones, lista de 2 comensales | Se usa la mitad de cada cantidad de la receta. |
| 0,3 kg + 200 g del mismo arroz; «ya tengo» 100 g | Necesidad de 500 g y pendiente de 400 g. |
| Pendiente anterior, paquete de 1 kg a 1,50 € | 1 paquete, coste 1,50 € y sobrante previsto de 600 g respecto a lo pendiente. |
| 1 kg exacto y paquete de 1 kg | 1 paquete; ningún envase adicional por error decimal. |
| Necesidad de 8 huevos, 2 disponibles y caja de 6 | Comprar 1 caja. |
| Existencias superiores a la necesidad | Pendiente cero y ninguna compra automática. |
| Misma palabra con estados distintos: lenteja seca/cocida | Permanecen ingredientes separados sin conversión implícita. |
| Dos necesidades compatibles del mismo producto de 300 g cada una; envase de 1 kg | Comprar 1 envase después de sumar, no 2. |
| Multipack y conserva escurrida | Se usa contenido utilizable comprobado; si falta, revisión manual. |
| Precio, cantidad o equivalencia desconocidos | Aviso y subtotal parcial; nunca completar con cero o datos supuestos. |
| Recalcular dos veces sin cambios | Mismos artículos, cantidades y total; sin doble descuento. |
| Aumenta necesidad después de marcar «Tengo todo» | Se conserva la cantidad cubierta anterior y aparece el nuevo faltante. |
| Cambia el menú tras editar/comprar líneas | Preservar decisiones compatibles y señalar las que necesitan revisión. |
| Producto habitual desaparece o cambia su formato | Solicitar revisión y no sustituir ni convertir silenciosamente. |
| Catálogo caído o importación parcial | Se mantiene la lista y la última copia válida con su fecha. |
| Dos móviles editan simultáneamente | No se pierden cambios; un conflicto se detecta y se puede resolver. |
| Usuario de otro hogar fuerza un identificador ajeno | Lectura, escritura y referencias cruzadas rechazadas en base de datos. |
| CSV antiguo actualiza un plato | No borra ingredientes, raciones revisadas ni preferencias de compra. |

## 10. Criterio de finalización

La funcionalidad está completa cuando una semana real con recetas revisadas produce una lista persistente y compartida, descuenta lo disponible una sola vez, recuerda productos, propone cantidades de compra correctas y muestra una estimación transparente. El usuario puede corregirla y actualizarla sin perder sus decisiones.

La integración de catálogo debe haberse contrastado con datos reales, además de los ejemplos de prueba. Si no se ha podido validar, entregar las partes funcionales y describir esa limitación expresamente. El carrito de Mercadona continúa siendo un proyecto posterior e independiente.
