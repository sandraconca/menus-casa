-- 0013_catalog.sql · Catálogo de Mercadona, producto habitual y producto elegido de cada semana
-- (paso C2, docs/continuacion-compra-catalogo-fotos.md apartado 6).
-- Se puede ejecutar más de una vez: lo que ya exista se deja como está.
--
-- El catálogo es común a todos los hogares y la app solo puede leerlo. Lo escribe el importador
-- (scripts/importar-catalogo.mjs) con la clave privilegiada, que vive solo en el ordenador de quien importa.
-- Cada producto va con su «contexto» (de qué copia y almacén salen los precios): una importación de
-- otro almacén iría con otro contexto y no pisaría estos datos. Hoy solo hay 'datania' (almacén desconocido).

-- Una fila por importación. Solo las «valida» cuentan.
create table if not exists catalog_imports (
  id uuid primary key default gen_random_uuid(),
  context text not null,
  source text not null,
  source_revision text,
  -- Fecha de la copia: es la fecha de los precios que se enseñan («precio de referencia del …»).
  source_date date not null,
  -- null = desconocido. No se atribuye a ninguna zona.
  warehouse text,
  -- Ámbito: categorías de primer nivel que trae (p. ej. 118 = Arroz). Solo dentro de ellas se marcan ausencias.
  category_ids int[] not null,
  expected_count int not null check (expected_count > 0),
  product_count int,
  status text not null default 'cargando' check (status in ('cargando', 'valida', 'fallida')),
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists catalog_products (
  context text not null,
  -- Identificador de Mercadona (texto: hay ids como '81649.1').
  id text not null,
  name text not null check (btrim(name) <> ''),
  brand text,
  category_id int not null,
  category text,
  packaging text,
  selling_method text not null check (selling_method in ('envase', 'granel')),
  -- Tal cual la ficha (size_format: kg, l, ud…).
  size numeric,
  size_format text,
  approx_size boolean not null default false,
  is_pack boolean not null default false,
  pack_size numeric,
  total_units int,
  drained_weight numeric,
  -- Lo aprovechable de un envase en la unidad de las recetas; null = no se sabe (se revisa, no se adivina).
  usable_qty numeric check (usable_qty is null or usable_qty > 0),
  usable_unit ingredient_unit,
  usable_basis text check (usable_basis in ('contenido', 'escurrido', 'aproximado')),
  -- A granel: mínimo y paso al pedir (en size_format).
  min_amount numeric,
  step numeric,
  -- Precio del envase (null a granel) y precio por medida (kg, l, docena o ud), por separado.
  pack_price numeric check (pack_price is null or pack_price >= 0),
  reference_price numeric check (reference_price is null or reference_price >= 0),
  reference_unit text check (reference_unit in ('kg', 'l', 'docena', 'ud')),
  bulk_price numeric,
  -- Lo que dice Mercadona: publicado y días o fecha sin servicio.
  published boolean not null default true,
  unavailable_from text,
  unavailable_weekdays smallint[] not null default '{}',
  thumbnail_url text check (thumbnail_url is null or thumbnail_url like 'https://prod-mercadona.imgix.net/%'),
  photo_url text check (photo_url is null or photo_url like 'https://prod-mercadona.imgix.net/%'),
  share_url text,
  -- Nombre en minúsculas y sin tildes, para buscar.
  search text not null,
  price_date date not null,
  -- Última importación válida que lo trajo.
  import_id uuid not null,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- No vino en una importación válida de su mismo ámbito. No es lo mismo que «no publicado» por Mercadona.
  absent_since timestamptz,
  check (usable_qty is null or usable_unit is not null),
  primary key (context, id)
);

create index if not exists catalog_products_search on catalog_products (context, category_id);

-- Área de carga: el importador sube aquí todo y luego se activa de una vez (catalog_activate).
-- Si algo falla a mitad, el catálogo de la app no se toca.
create table if not exists catalog_staging (like catalog_products including defaults);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'catalog_staging_pkey') then
    alter table catalog_staging add constraint catalog_staging_pkey primary key (import_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'catalog_staging_import') then
    alter table catalog_staging add constraint catalog_staging_import
      foreign key (import_id) references catalog_imports on delete cascade;
  end if;
end $$;

-- Permisos: 0003 da lectura y escritura por defecto a las tablas nuevas. Aquí se quita todo a los
-- usuarios de la app y se deja solo lectura del catálogo y de las importaciones.
alter table catalog_imports enable row level security;
alter table catalog_products enable row level security;
alter table catalog_staging enable row level security;

revoke all on catalog_imports, catalog_products, catalog_staging from anon, authenticated;
grant select on catalog_imports, catalog_products to authenticated;
grant select, insert, update, delete on catalog_imports, catalog_products, catalog_staging to service_role;

drop policy if exists catalog_imports_read on catalog_imports;
create policy catalog_imports_read on catalog_imports for select to authenticated using (true);
drop policy if exists catalog_products_read on catalog_products;
create policy catalog_products_read on catalog_products for select to authenticated using (true);
-- catalog_staging: sin políticas. Solo la ve el importador.

-- Activa una importación ya subida a catalog_staging, todo o nada.
-- Rechaza la carga si faltan filas o si trae muchos menos productos que la anterior válida.
create or replace function catalog_activate(p_import uuid) returns int
language plpgsql
set search_path = public
as $$
declare
  imp catalog_imports;
  n int;
  prev int;
begin
  select * into imp from catalog_imports where id = p_import for update;
  if not found then
    raise exception 'No existe la importación %', p_import;
  end if;
  if imp.status <> 'cargando' then
    raise exception 'La importación % está «%», no «cargando»', p_import, imp.status;
  end if;

  select count(*) into n from catalog_staging where import_id = p_import;
  if n <> imp.expected_count then
    raise exception 'Carga incompleta: % productos de %', n, imp.expected_count;
  end if;
  if exists (select 1 from catalog_staging where import_id = p_import and context <> imp.context) then
    raise exception 'Hay productos de otro contexto en la carga';
  end if;

  select product_count into prev from catalog_imports
  where context = imp.context and status = 'valida'
  order by finished_at desc limit 1;
  if prev is not null and n < prev * 0.8 then
    raise exception 'Trae % productos y la anterior válida %: no se activa', n, prev;
  end if;

  insert into catalog_products
  select * from catalog_staging where import_id = p_import
  on conflict (context, id) do update set
    name = excluded.name, brand = excluded.brand, category_id = excluded.category_id,
    category = excluded.category, packaging = excluded.packaging, selling_method = excluded.selling_method,
    size = excluded.size, size_format = excluded.size_format, approx_size = excluded.approx_size,
    is_pack = excluded.is_pack, pack_size = excluded.pack_size, total_units = excluded.total_units,
    drained_weight = excluded.drained_weight, usable_qty = excluded.usable_qty,
    usable_unit = excluded.usable_unit, usable_basis = excluded.usable_basis,
    min_amount = excluded.min_amount, step = excluded.step, pack_price = excluded.pack_price,
    reference_price = excluded.reference_price, reference_unit = excluded.reference_unit,
    bulk_price = excluded.bulk_price, published = excluded.published,
    unavailable_from = excluded.unavailable_from, unavailable_weekdays = excluded.unavailable_weekdays,
    thumbnail_url = excluded.thumbnail_url, photo_url = excluded.photo_url, share_url = excluded.share_url,
    search = excluded.search, price_date = excluded.price_date, import_id = excluded.import_id,
    updated_at = now(), absent_since = null;

  -- Ausentes: del mismo contexto y de las categorías de esta importación, que no han venido.
  update catalog_products
  set absent_since = coalesce(absent_since, now())
  where context = imp.context and category_id = any (imp.category_ids) and import_id <> p_import;

  update catalog_imports set status = 'valida', product_count = n, finished_at = now() where id = p_import;
  delete from catalog_staging where import_id = p_import;
  return n;
end $$;

revoke all on function catalog_activate(uuid) from public, anon, authenticated;
grant execute on function catalog_activate(uuid) to service_role;

-- Producto habitual del hogar para cada ingrediente. Sin clave ajena al catálogo: si el producto
-- deja de aparecer, la preferencia se conserva y la app pide revisarla.
create table if not exists household_products (
  household_id uuid not null references households on delete cascade,
  ingredient_id uuid not null,
  product_id text not null,
  -- Peso de una pieza para recetas en «ud» con productos por peso (lo escribe el hogar; paso D).
  piece_grams numeric check (piece_grams is null or piece_grams > 0),
  updated_at timestamptz not null default now(),
  primary key (household_id, ingredient_id),
  foreign key (household_id, ingredient_id) references ingredients (household_id, id) on delete cascade
);

alter table household_products enable row level security;
drop policy if exists household_products_member on household_products;
create policy household_products_member on household_products for all
  using (is_member(household_id)) with check (is_member(household_id));
grant select, insert, update, delete on household_products to authenticated;

-- Producto de cada línea de la lista en esa semana:
--   null      = sin elegir (si hay habitual, la app lo aplica y lo guarda como 'habitual')
--   habitual  = se puso el habitual (queda fijo aunque luego cambie el habitual)
--   elegido   = elegido a mano para esta semana
--   quitado   = quitado a mano: el habitual no vuelve a aparecer en esta semana
alter table shopping_list_ingredients add column if not exists product_id text;
alter table shopping_list_ingredients add column if not exists product_state text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shopping_list_ingredients_product') then
    alter table shopping_list_ingredients add constraint shopping_list_ingredients_product check (
      (product_state is null and product_id is null)
      or (product_state = 'quitado' and product_id is null)
      or (product_state in ('habitual', 'elegido') and product_id is not null)
    );
  end if;
end $$;

-- Sincronización: que la lista del otro móvil se entere de cambios en recetas y habituales.
do $$
declare t text;
begin
  foreach t in array array['dishes', 'ingredients', 'dish_ingredients', 'household_products'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
