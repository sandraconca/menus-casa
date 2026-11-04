-- 0016_extra_products.sql · Artículos añadidos a mano con producto, cantidad de compra y foto (D5).
-- Se puede ejecutar más de una vez: lo que ya exista se deja como está.
--
-- Los extras de texto libre siguen existiendo (product_id null). Cuando se les elige producto, se
-- rellenan product_id/context/buy_qty/buy_unit/buy_format y conservan su id y su lista.
-- La cantidad de un extra es de COMPRA (envases o peso), no una cantidad de receta.

alter table shopping_list_extras
  add column if not exists product_id text,
  add column if not exists context text,
  add column if not exists buy_qty numeric check (buy_qty is null or buy_qty > 0),
  add column if not exists buy_unit text check (buy_unit is null or buy_unit in ('envases', 'g', 'ml', 'ud')),
  add column if not exists buy_format text,
  -- Cantidad que había al marcarlo comprado; si luego se sube, vuelve a quedar pendiente.
  add column if not exists bought_qty numeric check (bought_qty is null or bought_qty >= 0),
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shopping_list_extras_product_fields') then
    alter table shopping_list_extras add constraint shopping_list_extras_product_fields check (
      (product_id is null and context is null and buy_qty is null and buy_unit is null and buy_format is null)
      or (product_id is not null and context is not null and buy_qty is not null and buy_unit is not null and buy_format is not null)
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shopping_list_extras_envases_enteros') then
    alter table shopping_list_extras add constraint shopping_list_extras_envases_enteros
      check (buy_unit <> 'envases' or buy_qty = trunc(buy_qty));
  end if;
end $$;

-- Un producto extra por lista: repetirlo acumula cantidad en la misma fila.
create unique index if not exists shopping_list_extras_product
  on shopping_list_extras (list_id, product_id)
  where product_id is not null;

-- RLS y grants ya existen en 0012; la tabla ya está en Realtime.
