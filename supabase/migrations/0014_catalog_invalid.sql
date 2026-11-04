-- 0014_catalog_invalid.sql · Fichas rechazadas por validación ≠ fichas ausentes
-- (cierre de C2, docs/continuacion-compra-catalogo-fotos.md apartado 8).
--
-- El adaptador puede descartar una ficha que no entiende (sin precio, sin nombre, método de venta
-- desconocido…). Esa ficha no es una ausencia: si ya teníamos una ficha válida del producto, se
-- conserva tal cual. Solo se marca ausente lo que de verdad no ha venido en la importación.
--
-- Se puede ejecutar más de una vez: las columnas se añaden solo si faltan y la función se sustituye.

alter table catalog_imports
  add column if not exists invalid_ids text[] not null default '{}',
  add column if not exists invalid_count int not null default 0,
  add column if not exists invalid_sample jsonb;

comment on column catalog_imports.invalid_ids is
  'Ids de fichas descartadas por validación en esta importación: no se marcan ausentes.';
comment on column catalog_imports.invalid_sample is
  'Primeras fichas descartadas, con su motivo, para poder revisarlas.';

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
  -- Las fichas rechazadas por validación no cuentan como ausencia: conservan su última ficha válida.
  update catalog_products
  set absent_since = coalesce(absent_since, now())
  where context = imp.context and category_id = any (imp.category_ids) and import_id <> p_import
    and id <> all (array_remove(imp.invalid_ids, null));

  update catalog_imports set status = 'valida', product_count = n, finished_at = now() where id = p_import;
  delete from catalog_staging where import_id = p_import;
  return n;
end $$;

revoke all on function catalog_activate(uuid) from public, anon, authenticated;
grant execute on function catalog_activate(uuid) to service_role;
