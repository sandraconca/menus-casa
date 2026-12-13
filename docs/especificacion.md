# Especificación técnica — Menú semanal para dos

Versión 1 · 31/10/2026. Fuente de verdad para Claude Code. Plan de producto: (documento privado)

## 1. Catálogos de clasificación de un plato

| Campo | Valores | Notas |
|---|---|---|
| slot_fit | comida, cena, ambas | Cuándo encaja el plato |
| carb | pasta, arroz, legumbre, patata, pan, otro_cereal, ninguno | Fuente principal de hidrato |
| protein | carne_blanca, carne_roja, procesada, pescado_blanco, pescado_azul, marisco, huevo, legumbre, lacteo, vegetal, ninguna | UNA proteína dominante por plato |
| veg_level | 0, 1, 2 | 0 sin verdura · 1 guarnición · 2 protagonista |
| heaviness | 1, 2, 3 | 1 ligero · 2 medio · 3 contundente |
| effort | rapido, normal, elaborado | rápido = menos de 20 min |
| main_ingredient | texto en minúsculas, singular | "pollo", "lenteja", "merluza" |
| tags | lista de texto libre | "invierno", "horno", "tupper" |
| preference | 1, 2, 3 | 1 normal · 2 nos encanta · 3 favorito |

Etiquetas de color en la interfaz (ver mockups): Pescado = pescado_blanco/pescado_azul/marisco ·
Carne = carne_roja · Ave = carne_blanca · Embutido = procesada · Huevo = huevo · Legumbre = legumbre ·
Queso = lacteo · Verdura = proteína ninguna con veg_level 2 · Otro = el resto.

Grupos usados por las reglas:
- pescado = pescado_blanco, pescado_azul, marisco
- carne = carne_blanca, carne_roja, procesada
- Las legumbres cuentan a la vez como hidrato (carb = legumbre) y como proteína (protein = legumbre).

## 2. Esquema SQL (base para `supabase/migrations/0001_init.sql`)

```sql
create type slot_fit       as enum ('comida','cena','ambas');
create type carb_source    as enum ('pasta','arroz','legumbre','patata','pan','otro_cereal','ninguno');
create type protein_source as enum ('carne_blanca','carne_roja','procesada','pescado_blanco','pescado_azul',
                                    'marisco','huevo','legumbre','lacteo','vegetal','ninguna');
create type effort_level   as enum ('rapido','normal','elaborado');
create type meal_type      as enum ('comida','cena');
create type slot_status    as enum ('planificado','fuera','libre');
create type menu_status    as enum ('borrador','confirmado');
create type rule_kind      as enum ('dura','blanda');

create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table household_members (
  household_id uuid not null references households on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (household_id, user_id)
);

create table dishes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  name text not null,
  slot_fit slot_fit not null default 'ambas',
  carb carb_source not null,
  protein protein_source not null,
  veg_level smallint not null check (veg_level between 0 and 2),
  heaviness smallint not null check (heaviness between 1 and 3),
  effort effort_level not null default 'normal',
  main_ingredient text not null,
  tags text[] not null default '{}',
  preference smallint not null default 1 check (preference between 1 and 3),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, name)
);

create table weekly_menus (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1), -- siempre lunes
  status menu_status not null default 'borrador',
  seed bigint,
  score numeric,
  created_at timestamptz not null default now(),
  unique (household_id, week_start)
);

create table menu_slots (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references weekly_menus on delete cascade,
  date date not null,
  meal meal_type not null,
  status slot_status not null default 'planificado',
  dish_id uuid references dishes on delete set null,
  locked boolean not null default false,
  note text,
  unique (menu_id, date, meal)
);

-- Plantilla fija de comidas fuera / libres (1 = lunes ... 7 = domingo)
create table default_slots (
  household_id uuid not null references households on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  meal meal_type not null,
  status slot_status not null,
  primary key (household_id, weekday, meal)
);

-- Reglas del generador. "code" = tipo de regla que implementa el generador (puede repetirse
-- con distintos params); "label" = texto que se muestra en la app.
create table rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  code text not null,
  label text not null,
  kind rule_kind not null,
  params jsonb not null default '{}',
  weight numeric not null default 1,
  active boolean not null default true
);

-- Seguridad: solo los miembros del hogar ven y tocan sus datos
create function public.is_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from household_members
                 where household_id = hid and user_id = auth.uid());
$$;

alter table households        enable row level security;
alter table household_members enable row level security;
alter table dishes            enable row level security;
alter table weekly_menus      enable row level security;
alter table menu_slots        enable row level security;
alter table default_slots     enable row level security;
alter table rules             enable row level security;

create policy households_member on households for select using (is_member(id));
create policy members_self on household_members for select using (user_id = auth.uid() or is_member(household_id));
create policy dishes_member  on dishes        for all using (is_member(household_id)) with check (is_member(household_id));
create policy menus_member   on weekly_menus  for all using (is_member(household_id)) with check (is_member(household_id));
create policy default_member on default_slots for all using (is_member(household_id)) with check (is_member(household_id));
create policy rules_member   on rules         for all using (is_member(household_id)) with check (is_member(household_id));
create policy slots_member   on menu_slots    for all
  using (exists (select 1 from weekly_menus m where m.id = menu_id and is_member(m.household_id)))
  with check (exists (select 1 from weekly_menus m where m.id = menu_id and is_member(m.household_id)));
```

Alta inicial (a mano, en el editor SQL de Supabase, tras crear los 2 usuarios en Authentication):
```sql
insert into households (name) values ('Casa') returning id;  -- apuntar el id
insert into household_members (household_id, user_id) values ('<id_hogar>', '<id_usuario_1>'), ('<id_hogar>', '<id_usuario_2>');
```

Fase 3 (no crear todavía): `ingredients (id, household_id, name, aisle)` y `dish_ingredients (dish_id, ingredient_id)`.

## 3. Reglas por defecto (seed de la tabla `rules`)

| code | label | kind | params | weight |
|---|---|---|---|---|
| no_repeat_dish | No repetir plato en 10 días | dura | {"days": 10} | — |
| no_consecutive_main | No repetir ingrediente principal el mismo día ni días seguidos | dura | {} | — |
| protein_min | Pescado mínimo | blanda | {"protein": ["pescado_blanco","pescado_azul","marisco"], "min": 3} | 10 |
| protein_min | Pescado azul mínimo | blanda | {"protein": ["pescado_azul"], "min": 1} | 4 |
| protein_min | Legumbres mínimo | blanda | {"protein": ["legumbre"], "min": 3} | 8 |
| protein_max | Carne máximo | blanda | {"protein": ["carne_blanca","carne_roja","procesada"], "max": 3} | 8 |
| protein_max | Procesada máximo | blanda | {"protein": ["procesada"], "max": 1} | 6 |
| protein_max | Huevo máximo | blanda | {"protein": ["huevo"], "max": 4} | 4 |
| carb_max_per_type | Cada hidrato máximo 2 veces | blanda | {"max": 2, "except": ["ninguno"]} | 6 |
| carb_same_day | Hidrato distinto en comida y cena | blanda | {} | 5 |
| veg_daily | Verdura todos los días | blanda | {"min_level": 1} | 8 |
| veg_dinner_bonus | Verdura protagonista en la cena | blanda | {} | 2 |
| heaviness_pair | Comida y cena complementarias | blanda | {"max_sum": 4} | 6 |
| protein_same_day | Proteína distinta en comida y cena | blanda | {} | 5 |
| recency_bonus | Premiar platos no comidos hace tiempo | blanda | {"weeks": 3} | 3 |
| preference_bonus | Premiar favoritos | blanda | {} | 2 |
| weekday_effort | Platos sencillos entre semana | blanda | {"weekdays": [1,2,3,4], "avoid": "elaborado"} | 3 |

Referencia nutricional (AESAN 2022, por persona y semana, dieta completa): legumbres ≥ 4, pescado ≥ 3
(priorizando azul), huevos ≤ 4, carne ≤ 3 (priorizando ave y conejo, minimizando procesada).
Los valores por defecto son algo más bajos en legumbres porque algunas comidas se hacen fuera.

## 4. Algoritmo del generador

Entrada: platos activos, reglas activas, historial (menu_slots de las 4 semanas anteriores), la semana
(14 huecos) con los huecos ya fijados: status fuera/libre (de default_slots o elegidos) y huecos con locked = true.
Salida: un plato por hueco planificado + puntuación total + desglose por regla + avisos.

Pasos:
1. Huecos a rellenar = huecos planificados, no bloqueados, en orden cronológico (lunes comida, lunes cena, ...).
2. Para cada hueco:
   a. Candidatos = platos que pasan TODAS las reglas duras, mirando todos los huecos ya rellenos
      (anteriores, posteriores bloqueados, y el historial para no_repeat_dish y para el domingo anterior):
      - D1 slot_fit compatible con la toma.
      - D2 no_repeat_dish: no está en la semana ni en los últimos N días.
      - D3 no_consecutive_main: su main_ingredient no aparece el mismo día ni en el día anterior/siguiente.
      - D4 active = true.
   b. Si no hay candidatos: relajar D2, luego D3, y si aún no hay, cualquier plato con slot_fit compatible.
      Registrar un aviso para ese hueco.
   c. Puntuar cada candidato (score incremental = Σ weight × aporte):
      - protein_min: +1 si su proteína está en el grupo y el contador va por debajo del mínimo.
      - protein_max: −1 × (exceso) si con él se supera el máximo.
      - carb_max_per_type: −1 × (exceso) si su hidrato supera el máximo semanal.
      - carb_same_day / protein_same_day: −1 si coincide con la otra toma del mismo día.
      - veg_daily: −1 si la otra toma del día ya está rellena con veg 0 y este plato también tiene veg 0.
      - veg_dinner_bonus: +0.5 si es cena y veg_level = 2.
      - heaviness_pair: −(suma − max_sum) si la suma con la otra toma del día supera max_sum.
      - recency_bonus: + min(semanas desde la última vez / weeks, 1); nunca comido = 1.
      - preference_bonus: + (preference − 1) / 2.
      - weekday_effort: −1 si effort = elaborado y el día está en weekdays.
   d. Elegir entre los 5 mejores al azar con probabilidad ∝ exp(score) (PRNG con semilla, p. ej. mulberry32).
3. Puntuación de la semana = Σ scores incrementales − Σ weight × incumplimiento final de cada cuota
   (protein_min: max(0, min − n); protein_max y carb_max_per_type: max(0, n − max)).
4. Repetir 200 veces con semillas seed, seed+1, ... y devolver la mejor semana (y su semilla).
5. Desglose para el panel de equilibrio: por cada regla blanda, valor actual vs objetivo y estado (cumple / falta / se pasa).

Alternativas para un hueco (`suggestAlternatives(week, slot)`): con el resto de la semana fijo, puntuar
todos los candidatos válidos de ese hueco y devolver los 5 mejores con sus motivos (las reglas cuyo aporte
es distinto de 0, en texto: "añade pescado: 2 → 3", "repite arroz hoy").

Funciones puras en `src/generator`: `generateWeek(input, seed)`, `scoreWeek(week, rules)`,
`suggestAlternatives(input, slotKey)`. Sin acceso a red, sin `Date.now()` dentro (la fecha llega como dato).

## 5. Importación de platos (CSV)

Archivo `datos/platos_plantilla.csv`, UTF-8, separador `;` (para que Excel en español lo abra bien;
el importador acepta también `,`). Cabecera en español:

`nombre;cuando;hidrato;proteina;verdura;contundencia;esfuerzo;ingrediente_principal;etiquetas;preferencia;notas`

- cuando → slot_fit · hidrato → carb · proteina → protein · verdura → veg_level · contundencia → heaviness
- esfuerzo → effort · ingrediente_principal → main_ingredient · etiquetas separadas por `|` → tags
- preferencia vacía = 1. Valores sin tilde, en minúsculas, tal cual en los catálogos.
- Columna opcional `tipo`: plato (por defecto), acompanamiento o postre. Si el archivo no la trae, los platos que ya
  existen conservan su tipo.
- El importador valida cada fila y muestra los errores con su número de fila; no importa nada si hay errores
  (o permite importar solo las filas válidas, preguntando). Platos con nombre ya existente: se actualizan.

## 6. Decisiones de diseño (mockup v2, 31/10/2026)

Mockup: (documento privado)

- **Regenerar por hueco** (sustituye al botón grande de regenerar la semana): cada comida/cena tiene un
  botón pequeño que reemplaza el plato por la mejor alternativa de `suggestAlternatives` distinta de la
  actual (y de las ya descartadas en esa sesión). Abajo de la semana queda un botón discreto
  "Regenerar los huecos sin bloquear". Una semana vacía muestra "Generar semana".
- **Elección manual**: al tocar un hueco se abre "Elegir plato" con un buscador sobre TODOS los platos
  activos (que encajen en la toma) y, debajo, las 5 sugerencias con su motivo. Un plato elegido a mano
  se guarda con `locked = true` y puede saltarse reglas duras: en ese caso se muestra el aviso en Equilibrio,
  no se bloquea la elección.
- **Historial**: las semanas se guardan siempre (`weekly_menus` + `menu_slots`), no hace falta tabla nueva.
  Pantalla Historial (pestaña propia en la navegación):
  - Resumen de las últimas N semanas (por defecto 5): nº de comidas en casa por proteína (barras),
    los 3 platos más repetidos y los platos activos que no aparecen en esas N semanas (botón "Proponer",
    que los mete como sugerencia en la semana actual).
  - Lista de semanas, de la más reciente a la más antigua: cuadrícula 2 × 7 (comida/cena × día) coloreada
    por proteína, huecos "fuera" con borde discontinuo, y una línea con los conteos (pescado, legumbre,
    carne y ave, huevo). Tocar una semana la abre en modo lectura; "Repetir" la copia a otra semana.
- **Página de inicio "Menú para dos"** (pantalla al abrir la app): fondo beige claro (#F0EDE9) a juego con la ilustración, título
  en Fredoka (Google Fonts), ilustración principal = `public/img/hipopotamos.jpg` (dos hipopótamos cocineros, obra de la dueña del proyecto; usarla tal cual, esquinas redondeadas 24 px, ~236 px de ancho) y recuadros que llevan a:
  Semana actual (grande, con lo que toca hoy), Equilibrio, Platos, Historial, Nuevo plato y una fila
  de Ajustes (reglas y comidas fuera).
- **Navegación inferior** en todas las pantallas principales: Inicio · Semana · Platos · Historial.
  Ajustes se abre desde Inicio y desde Equilibrio ("Ajustar reglas").

## 7. Cambios tras probar la app (02/11/2026)

- **Acompañamientos**: `dishes.role` = 'plato' | 'acompanamiento'. Un acompañamiento nunca ocupa un hueco
  solo; se añade a un plato (`menu_slots.side_dish_id`). Su verdura y contundencia cuentan en las reglas del
  día. El generador puede añadir un acompañamiento de verdura si un día queda sin verdura y no rompe
  heaviness_pair. Primer acompañamiento: Verduritas en tempura.
- **Postres** (0020): `dishes.role` = 'postre'. Solo recetario: el generador, «Elegir plato», «Proponer»,
  los olvidados del Historial y las Ideas con IA los ignoran. En Platos tienen su filtro y su categoría de
  color («Postre», sea cual sea la proteína). Al importar una receta, la IA devuelve `role` («postre» para
  dulces) y se puede cambiar en «Revisar y guardar»; `save_ai_dish` solo acepta plato o postre.
- **Ingrediente principal máximo 1 vez por semana** (regla dura `max_main_per_week`, sustituye a
  `no_consecutive_main`): params {"default": 1, "limits": {"pollo": null, "atún": null, "carne picada": 2,
  "huevo": 2}} (null = sin límite). Garbanzo, salmón y gambón: 1 (el valor por defecto). Albóndigas tienen
  main_ingredient «carne picada». Efecto: un solo gambón, salmón, garbanzo o pizza por semana.
- **Reglas desactivadas o ajustadas**: «Platos sencillos entre semana» desactivada; «Proteína distinta en comida
  y cena» compara por grupo y pesa 12; «Legumbres mínimo» = 2.

## 8. Ingredientes de los platos (03/11/2026, paso A de la lista de la compra)

Plan completo en `docs/plan-lista-compra-mercadona.md`. Orden acordado: A recetas · B lista sin catálogo ·
C validación del catálogo (y catálogo y preferencias solo si los datos reales sirven) · D envases y coste.

- Migración `0010_ingredients.sql`: tablas `ingredients` (nombre, nombre normalizado único por hogar, sección,
  `is_basic`, `aliases`) y `dish_ingredients` (cantidad nullable > 0, unidad `g` | `ml` | `ud`, nota; un
  ingrediente una vez por plato). `dishes.servings_base` (2) y `dishes.ingredients_status`
  (`pendiente` | `revisado`). Claves compuestas con `household_id`: no se puede enlazar nada de otro hogar.
- Secciones: Fruta y verdura, Carne y pescado, Refrigerados, Despensa, Congelados, Otros.
- Cantidad vacía = sin definir («al gusto»): queda pendiente, nunca cuenta como cero. kg y l se guardan como g y ml.
- Raciones base y comensales = 2; se guardan, sin selector en la interfaz.
- Básicos (especias, ajo, salsas…): no entrarán en la lista salvo que se pidan.
- `0011_recipe_steps.sql`: `dishes.recipe_steps` (texto opcional, un paso por línea; la ficha los numera y quita
  la numeración escrita a mano).
- Ficha del plato `/platos/:id` (docs/mockup/FichaPlato.dc.html), a la que lleva tocar un plato en Platos: etiquetas,
  aviso amarillo «Receta pendiente de revisar» con «Está bien», «Ingredientes · para 2» (los básicos aparte, en
  «Además, de casa»), «Cómo se hace» con «Editar» (abre el editor con el cursor en los pasos) o «Aún no hay
  receta · Escribirla», «Ponerlo en la semana» (Proponer; no en acompañamientos ni desactivados) y «Editar plato».
- Editor `/platos/:id/editar` (EditarPlato.dc.html): nombre, enlace a «Clasificación» (`/platos/:id/clasificacion`,
  el formulario de siempre; guarda antes el borrador si hay cambios), ingredientes con cantidad y unidad
  (g, ml, ud o al gusto), pasos y «Receta revisada». Nada se guarda hasta «Guardar».
- «Añadir ingrediente» (AnadirIngrediente.dc.html): busca entre los ingredientes del hogar (sección y en cuántos
  platos sale) o crea uno nuevo con sección y «básico»; cantidad para las raciones del plato.
- En Platos: punto amarillo en los platos con receta pendiente y filtro «Pendientes · N».
- `datos/recetas.csv` (Ajustes → Datos → Importar recetas): `plato;ingrediente;cantidad;unidad;seccion;basico;nota`,
  UTF-8 con BOM, separador `;`, coma decimal. Unidad vacía con nota que empieza por «al gusto» = cantidad sin
  definir. `basico` = si/no. Platos emparejados por nombre normalizado (minúsculas, sin tildes ni espacios
  sobrantes). Crea los ingredientes que falten (los existentes conservan sección y básico), sustituye la
  composición de los platos pendientes, no toca los revisados y deja los importados como pendientes.
- «Pizza integral» (la genérica) queda desactivada en 0010.

## 9. Próxima compra permanente (07/11/2026)

- `purchase_lists`, `purchase_list_items` y `purchase_favorites` (migración `0018_purchase_lists.sql`)
  forman una lista permanente por hogar, independiente del menú y de la semana.
- Una sola lista activa por hogar (índice único parcial). Al crearla desde los dos móviles se relee la
  que gane; no se duplica.
- Los artículos guardan producto o texto, sección y estado `pending` / `cart` / `bought`. No hay
  cantidades de receta, envases, equivalencias ni controles de unidades.
- Un producto aparece una sola vez por lista. Los textos se deduplican por `name_key` normalizado
  (minúsculas, sin tildes y con espacios colapsados); no se fusionan alimentos parecidos.
- «Añadir desde el menú» propone ingredientes de una semana concreta; no añade nada hasta que se
  seleccionan. «Traer pendientes de una semana» es la incorporación inicial explícita y solo copia
  pendientes de esa lista semanal. «Añadir habituales» usa `purchase_favorites`, que es independiente
  de la asociación ingrediente → producto.
- «Finalizar compra» archiva la lista y crea otra activa copiando los pendientes. Los artículos
  confirmados quedan como comprados. El carrito de Mercadona no se toca.
- Enviar a Mercadona lee esta lista activa, comprueba el carrito actual y añade una unidad de venta
  si el producto no está; si ya está, conserva su cantidad.
- Las listas semanales (`shopping_lists`) y sus columnas de cantidades se conservan como fuente de
  sugerencias y compatibilidad, pero **no son la lista activa de Compra**.

## 9bis. Lista semanal histórica (solo sugerencias)

> **No es la lista activa de Compra.** Se conserva para compatibilidad y para proponer ingredientes
> desde un menú; sus cantidades, decisiones y equivalencias no se usan al enviar a Mercadona.

- Las cantidades de las recetas se quedan en la ficha del plato. `weekNeeds`/`lineOf` siguen decidiendo si un
  ingrediente está pendiente, ya se tiene o está quitado, pero **Compra no muestra ni edita cantidades**.
- Cada producto elegido cuenta como **una unidad de venta**. Si varios ingredientes comparten producto, se agrupa
  en una sola línea.
- El coste estimado suma el precio de una unidad de cada producto por coger. Un producto sin precio se marca como
  pendiente y nunca se suma como cero.
- Migración `0012_shopping.sql`: `shopping_lists`, `shopping_list_ingredients` (decisiones por ingrediente) y
  `shopping_list_extras` (texto o producto añadido). RLS, grants y Realtime. La lista se crea al tocar algo.
- Pantalla `/compra?w=AAAA-MM-DD`: progreso, avisos de recetas, **una tarjeta por categoría** con icono, nombre en
  mayúsculas, contador «N por coger» y chevron; el estado plegado se guarda en el móvil. Los básicos tienen su
  propia tarjeta con el mismo formato. Incluye «Añadir algo» y «Quitados (N)».
- Detalle del artículo: «De dónde sale» (día y plato, sin cantidades), «¿Ya lo tienes en casa?» No / Sí,
  producto (Elegir, Cambiar, Quitar), «En el carro» y «Quitar de la lista». No hay «Una parte», cantidades,
  equivalencias ni avisos de formato.
- Los artículos añadidos a mano son producto o texto, sin cantidad.
- Las columnas antiguas de `shopping_purchases`, `product_equivalences` y `shopping_list_extras.buy_qty`/`buy_unit`
  se conservan en la base de datos pero Compra ya no las usa.
- Barra inferior: Inicio · Semana · Compra · Platos. Cada cambio guarda solo sus campos.

## 10. Catálogo de Mercadona, producto habitual y fotos (04/11/2026, pasos C1 y C2)

- Muestra previa (C1): `docs/muestra-catalogo.md`, `datos/muestra-catalogo.json`, página `/dev/muestra` solo en
  desarrollo.
- Migración `0013_catalog.sql` (comprobaciones en `supabase/checks/0013_catalog_checks.sql`):
  - `catalog_products`: catálogo común a todos los hogares, sin `household_id`, solo lectura para la app
    (se revocan los permisos por defecto de 0003). Clave (`context`, `id`): el contexto dice de qué copia y
    almacén salen los precios; hoy solo `datania` (almacén desconocido), y otra fuente no pisaría estos datos.
    Precio del envase y precio por medida (kg, l, docena, ud; «100 g» pasa a kg) por separado; cantidad
    aprovechable (contenido, escurrido o aproximado; null si no se sabe); fotos solo de
    `prod-mercadona.imgix.net`; `price_date` = fecha de la copia.
  - `absent_since`: no vino en una importación válida de su mismo ámbito (categorías). Distinto de
    `published = false` / `unavailable_from`, que es lo que dice Mercadona.
  - `catalog_imports` + `catalog_staging` + `catalog_activate()`: el importador sube todo al área de carga y la
    función lo activa de una vez (todo o nada). Rechaza cargas incompletas o con menos del 80 % de productos que
    la anterior válida. Solo la puede ejecutar la clave privilegiada.
  - `0014_catalog_invalid.sql`: una ficha que el adaptador rechaza (sin precio, sin nombre…) no es una ausencia.
    Se guarda su id en `catalog_imports.invalid_ids` y su motivo en `invalid_sample`; `catalog_activate` no la
    marca ausente y se conserva su última ficha válida. Solo se marca ausente lo que de verdad deja de venir.
    La app tampoco aplica sola un habitual ausente o con `published = false`.
  - `household_products`: producto habitual por ingrediente (+ `piece_grams` para el paso D). RLS por hogar.
  - `shopping_list_ingredients.product_id` / `product_state`: producto de esa semana. null = sin elegir;
    `habitual` = se aplicó el habitual y queda fijo aunque luego cambie; `elegido` = a mano; `quitado` = el
    habitual ya no vuelve esa semana.
  - Realtime también para `dishes`, `ingredients`, `dish_ingredients` y `household_products`.
- Importador `scripts/importar-catalogo.mjs` (instrucciones en `docs/importar-catalogo.md`): secciones de comida
  y bebida (categorías 1 a 19 de primer nivel, unas 3000 fichas), valida todo antes de tocar Supabase, clave en
  `.env.importador` (no se sube a git). Adaptador puro y con tests en `src/mercadona/adapter.ts`.
- Compra:
  - Lista: fila con foto, ingrediente y producto elegido; sin cantidades, envases ni unidades.
  - Detalle: «De dónde sale» sin cantidades, «¿Ya lo tienes en casa?» No / Sí, producto (Elegir, Cambiar,
    Quitar, guardar como habitual al elegir), «En el carro» y «Quitar de la lista». Sin equivalencias ni avisos
    de formato.
  - Hoja «Elegir producto»: búsqueda determinista y progresiva. Normaliza tildes, quita palabras vacías
    («de», «en»…), singulariza sin recortar palabras, usa `ingredients.aliases` y sinónimos controlados
    (ternera/vacuno, alitas/alas, espagueti/spaghetti…). Primero exige las palabras del alimento; si no hay
    coincidencias adecuadas, amplía a categoría y características. Separa **Coincidencias** de **Alternativas
    para revisar**, con el motivo (congelado, preparado, no integral, no lonchas, otro corte…). No elige nada
    sola. «Usar esta semana» y «Usar y guardar como habitual». Si cambia la búsqueda, la elección anterior deja
    de estar visible y no se puede confirmar: hay que tocar un resultado de la búsqueda actual. El botón «Ver
    más resultados» amplía manualmente sin perder el alimento principal.
  - En la lista, miniatura de 52 px y el nombre del producto bajo el del ingrediente.
  - El habitual se aplica (y se guarda) en las líneas sin producto de cualquier semana que se abra, solo si su
    ficha sigue disponible en la última copia y está publicada. Si no, la asociación se conserva para cuando
    vuelva, pero la línea queda sin producto y se elige otro. Cambiar de producto desmarca «en el carro».
  - Si el catálogo no responde, la lista se enseña igual (el catálogo se carga después).
- Fotos: hueco cuadrado fijo, `object-contain`, carga diferida, icono si fallan. La PWA guarda las fotos vistas
  (400 como mucho, 60 días). Sin red se ven las fotos ya vistas, pero la lista en sí todavía necesita conexión.
- Sincronización: los guardados van siempre a la semana donde se hicieron, una carga que llega tarde se descarta,
  y los borrados se escuchan sin filtro (Supabase no filtra los DELETE).
- Búsqueda (mejora de C2): `src/mercadona/search.ts` (puro) + `searchProducts` en `src/lib/products.ts`.
  `ingredients.aliases` se lee en la lista y se pasa al selector; no se renombran ingredientes ni se fusionan.
- Compra por producto (07/11/2026): `src/shopping/purchase.ts` agrupa por producto y usa una unidad de venta
  (envase = 1; granel = mínimo de la tienda). No calcula envases de receta, equivalencias ni cantidades manuales.
  `0015_purchase.sql` y sus columnas (`shopping_purchases`, `product_equivalences`, `buy_qty`, etc.) se conservan
  por compatibilidad, pero ya no se usan desde la interfaz ni desde la propuesta.
- Artículos añadidos a mano: texto libre o producto del catálogo, sin cantidad; se agrupan por producto en la
  compra. No se crean ingredientes ni platos.
