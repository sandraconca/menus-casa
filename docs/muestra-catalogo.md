# Muestra del catálogo de Mercadona (paso C1)

Fecha: 4 de noviembre de 2026. Plan: `docs/continuacion-compra-catalogo-fotos.md`, apartado 5.

Este paso es solo una muestra para revisar. No hay migraciones, no hay cambios en Compra y no se ha descargado el catálogo entero.

- **Datos:** `datos/muestra-catalogo.json` (21 productos).
- **Cómo se genera:** `node scripts/muestra-catalogo.mjs`. Con `--comparar`, además consulta la ficha de cada producto en la tienda, una petición por producto con pausa.
- **Para verla:** `npm run dev` y abrir `/dev/muestra`. Esa página no existe en la app publicada.
- **Fuente:** copia [datania/mercadona-catalog](https://huggingface.co/datasets/datania/mercadona-catalog), revisión `a4300ad` del 2/11/2026 (se actualiza cada lunes). La copia tiene licencia MIT, pero esa licencia no cubre las fotos: son de Mercadona.

## La muestra

En la tabla, «€/medida» es el precio por kilo, por litro o por docena.

| Ingrediente (unidad de la receta) | Producto | Formato | Aprovechable | Envase | €/medida | Conversión |
| --- | --- | --- | --- | --- | --- | --- |
| Macarrones (g) | Macarrón Hacendado | Paquete · 1 kg | 1000 g | 1,20 € | 1,20 €/kg | automática |
| Arroz basmati (g) | Arroz basmati aromático Hacendado | Paquete · 1 kg | 1000 g | 2,10 € | 2,10 €/kg | automática |
| Huevos (ud) | Huevos grandes L | Paquete · 12 ud | 12 ud | 3,05 € | 3,05 €/docena | automática |
| Cebolla (ud) | Cebollas | Malla · 1 kg | 1000 g | 1,50 € | 1,50 €/kg | **revisar** |
| Pimiento rojo (ud) | Pimiento rojo | Pieza · ≈ 0,3 kg | ≈ 300 g | ≈ 0,87 € | 2,90 €/kg | aproximada |
| Aguacate (ud) | Aguacate | Pieza · ≈ 0,21 kg | ≈ 210 g | ≈ 1,18 € | 5,60 €/kg | aproximada |
| Tomate cherry (g) | Tomates cherry | Bandeja · 0,5 kg | 500 g | 2,20 € | 4,40 €/kg | automática |
| Patatas (g) | Patatas | Malla · 3 kg | 3000 g | 4,65 € | 1,55 €/kg | automática |
| Albóndigas de cerdo (ud) | Albóndigas de cerdo | Bandeja · 0,84 kg (24 ud) | 840 g | 4,55 € | 5,42 €/kg | automática |
| Pechuga de pollo (g) | Filetes pechuga de pollo | Bandeja · ≈ 0,56 kg | ≈ 560 g | ≈ 4,31 € | 7,70 €/kg | aproximada |
| Carne picada mixta (g) | Preparado de carne picada vacuno y cerdo | Bandeja · 0,5 kg | 500 g | 4,10 € | 8,20 €/kg | automática |
| Salmón fresco (g) | Porción de salmón | Bandeja · ≈ 0,35 kg | ≈ 350 g | ≈ 8,22 € | 23,50 €/kg | aproximada |
| Atún al natural (g) | Atún claro al natural Hacendado | Pack de 6 latas · 0,48 kg | 360 g escurrido | 4,20 € | 11,67 €/kg | automática |
| Garbanzo cocido (g) | Garbanzo cocido Hacendado | Tarro · 0,57 kg | 400 g escurrido | 0,80 € | 2,00 €/kg | automática |
| Tomate triturado (g) | Tomate triturado Hacendado | Bote · 0,8 kg | 800 g | 1,00 € | 1,25 €/kg | automática |
| Queso feta (g) | Queso feta mezcla Hacendado en dados | Tarrina · 0,37 kg | 150 g escurrido | 2,40 € | 16,00 €/kg | automática |
| Nata líquida para cocinar (ml) | Nata ligera para cocinar Hacendado | Pack-3 · 0,6 l | 600 ml | 1,85 € | 3,08 €/l | automática |
| Caldo de verduras (ml) | Caldo de verduras casero Gallina blanca | Brik · 1 l | 1000 ml | 1,80 € | 1,80 €/l | automática |
| Edamame (g) | Edamame soja verde Hacendado ultracongelada | Paquete · 0,5 kg | 500 g | 1,75 € | 3,50 €/kg | automática |
| Arroz blanco congelado (ud) | Arroz para microondas Hacendado ultracongelado | Paquete · 1 kg (6 bolsitas) | 1000 g | 1,90 € | 1,90 €/kg | automática |
| Gambón crudo congelado (g) | Gambón congelado | Granel (de 0,15 en 0,15 kg) | se pide el peso | por peso | 12,95 €/kg | aproximada |

Resultado: **15 automáticas, 5 aproximadas y 1 para revisar**.

Los productos los he elegido yo a mano entre los candidatos de cada categoría. En C2 la elección la haréis vosotras con «Elegir producto».

## Qué significan los campos (comprobado en esta muestra)

- **`unit_price` es el precio del envase**, salvo a granel. En el gambón vale 1282,05, que no es el precio de nada. A granel solo sirven `bulk_price` y `reference_price`, el precio por kilo.
- **`reference_price` usa el peso escurrido cuando lo hay.** Por ejemplo, el feta: 2,40 € / 0,15 kg = 16 €/kg, no 6,49 €/kg. Para comparar productos vale; para calcular «cuánto pago» hay que usar el precio del envase.
- **`approx_size`, o `is_variable_weight`, significa peso variable:** piezas de verdura y bandejas de carne o pescado. El precio del envase es aproximado y la ficha no dice cuánto puede variar.
- **`drained_weight`** aparece en conservas, tarros y el feta. Es lo que se usa en la receta.
- **`total_units`** es el número de piezas que trae: 24 albóndigas, 6 latas, 6 bolsitas de arroz. Gracias a él, recetas en «ud» con envases por peso salen automáticas.
- **`is_pack` y `pack_size`:** que es un pack, y lo que trae cada unidad del pack (por ejemplo, 3 briks de 0,2 l).
- **El formato de referencia no es uniforme:** la docena aparece como `dc` y también como `dz`, y el litro como `L`. Hay que normalizarlo al importar.
- **Fichas sin contenido:** algunas traen `unit_size` vacío (por ejemplo, «Langostino crudo Hacendado», que no está en la muestra). Se marcarían «para revisar»; nunca se adivina el contenido.
- **Disponibilidad:** los 21 están `published` y sin `unavailable_from`. Eso solo dice que están en la tienda online. No hay stock por tienda ni por almacén, así que la disponibilidad real queda como **desconocida**.

## Copia frente a tienda

Con `--comparar` consulté las 21 fichas en tienda.mercadona.es el 4/11. **Los 21 precios coinciden con la copia del 2/11.** Aun así:

- La copia es semanal, así que un precio puede tener hasta una semana. En la app hay que enseñarlo como «precio de referencia del día X», no como precio actual.
- No he indicado almacén ni código postal. No sé de qué almacén son los precios ni si cambian según la zona.
- La API de la tienda no es oficial y tiene protección antibots. La usé con 21 peticiones lentas. No la usaría para importar: el importador debe leer la copia de datania.

## Fotos (probadas en la app a 390 px)

- **Las 21 cargan.** La miniatura es de 300×300, pesa unos 8–10 KB y tarda 100–140 ms. La foto de detalle es de 600×600.
- **Nitidez:** se ven nítidas en pantalla de densidad 2×, a 64 px en la lista y a 300 px en la hoja.
- **Proporciones:** todas son cuadradas con fondo blanco. Con `object-contain` en un hueco cuadrado no se recorta nada y la lista no salta mientras cargan.
- **Otros tamaños:** imgix los sirve (`w=120` → 2,6 KB), así que se podría pedir el tamaño exacto de cada pantalla.
- **Foto rota:** probado simulando un dominio que no existe. Sale «Sin foto» en el mismo hueco y la fila se queda igual.
- **Sin red:** ahora mismo la app (service worker) guarda solo sus propios archivos, no las fotos. Sin conexión solo se verían las que el navegador tenga en su caché; el servidor permite guardarlas un año y admite CORS. **Propuesta para C2:** guardar en la app las fotos que se vayan viendo, con un límite de unos cientos, para que la lista se vea en el súper aunque falle la cobertura.
- **No he podido comprobarlo en un iPhone ni en un Android de verdad,** ni con la app instalada y el modo avión puesto. Lo probaríamos en C2.
- **Derechos:** las fotos se enlazan desde el servidor de Mercadona, no se copian ni se suben a nuestro proyecto. Es una app privada para dos personas, pero conviene saber que las fotos no son nuestras.

## Qué se puede automatizar

**Automática** (misma unidad, o el envase dice cuántas piezas trae): pasta, arroz, legumbre cocida, conservas, briks, congelados por peso, huevos y bandejas que dicen cuántas piezas traen. Envases = necesidad ÷ aprovechable, redondeando hacia arriba.

**Aproximada:** se puede calcular, pero el resultado lleva «≈».
- Piezas de fruta y verdura: 1 pieza = 1 ud de la receta.
- Carne y pescado de peso variable.
- Granel: se pide el peso en pasos de 0,15 kg.

**Revisar:**
- **La receta cuenta piezas y la tienda vende por kilo** (cebolla en malla). Falta el peso de una pieza. No lo invento: en C2 se pediría una vez («1 cebolla ≈ ___ g») y se guardaría con el producto habitual. Con eso pasaría a aproximada.
- **Fichas sin contenido** (`unit_size` vacío).

**Cosas que la muestra deja claras para C2:**
- **La búsqueda por nombre da falsos positivos:** «huevo» encuentra «Macarrón al huevo»; «nata», «desnatado»; «arroz», «Noodles de arroz». Confirma que no hay que asignar el primer resultado sin que lo elijáis.
- **El tamaño del envase importa:** las patatas en malla de 3 kg, para 600 g de la semana, salen a 4,65 € aunque se gaste una parte. El coste de la fase D debería separar «lo que pagáis» de «lo que gastáis esta semana».
- **Un mismo ingrediente tiene formatos muy distintos:** arroz seco o cocido, garbanzo seco, cocido o congelado, tomate fresco, triturado o frito. El selector debe enseñar el formato junto al nombre.

## Propuesta para C2 (para decidir después de ver la muestra)

1. **Catálogo** (`catalog_products`, migración 0013).
   - Solo categorías de comida: unas 15 de las 26. La copia entera tiene 4380 productos; de comida serán unos 3000.
   - Guarda: id, nombre, marca, categoría, formato normalizado, aprovechable, precios con su fecha y URLs de foto (no las fotos).
   - **Decisión vuestra:** el catálogo es igual para todos los hogares. Propongo una tabla común de solo lectura, sin `household_id`, aunque CLAUDE.md dice que toda tabla lleva `household_id`. La alternativa es una copia por hogar, más sencilla de proteger pero duplicada.
2. **Importador** (`scripts/importar-catalogo.mjs`).
   - Lo ejecutaríais vosotras de vez en cuando (o una tarea semanal más adelante) con la clave privilegiada solo en vuestro ordenador.
   - Lee la copia de datania, valida cada ficha y conserva la última copia buena si algo falla.
3. **Producto habitual** (`household_products`): ingrediente → producto, con el peso por pieza cuando haga falta. Lleva `household_id` y RLS.
4. **Elección de la semana:** `product_id` en `shopping_list_ingredients`, separada del producto habitual.
5. **«Elegir producto»** en el detalle del ingrediente:
   - buscador sobre el catálogo guardado, con foto, nombre, formato y precio de referencia;
   - botones «Usar esta semana» y «Guardar como habitual».
6. **Fotos guardadas en la app** para verlas sin red.
7. **Arreglos de sincronización** del apartado 8 del plan, empezando por recargar la lista cuando cambie una receta.
