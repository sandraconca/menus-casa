-- 0015_purchase.sql · Cantidades manuales, equivalencias y «Tengo todo» por cantidades (paso D2).
-- Se puede ejecutar más de una vez: lo que ya exista se deja como está.
--
-- La cantidad manual se guarda por lista + contexto de catálogo + producto, NO por ingrediente:
-- dos ingredientes que comparten producto comparten una sola decisión de compra.
-- Las equivalencias se guardan por hogar + contexto + producto y formato; si el formato cambia, la
-- app las ignora y pide revisión, nunca inventa un peso por pieza.

-- Cantidad final editada de un producto en una lista.
create table if not exists shopping_purchases (
  household_id uuid not null references households on delete cascade,
  list_id uuid not null,
  context text not null,
  product_id text not null,
  -- Envases (entero) o peso/unidades en la base del producto.
  buy_qty numeric not null check (buy_qty > 0),
  buy_unit text not null check (buy_unit in ('envases', 'g', 'ml', 'ud')),
  check (buy_unit <> 'envases' or buy_qty = trunc(buy_qty)),
  -- Huella del formato del producto cuando se editó: si cambia, la cantidad deja de aplicarse.
  buy_format text not null,
  updated_at timestamptz not null default now(),
  primary key (list_id, context, product_id),
  foreign key (household_id, list_id) references shopping_lists (household_id, id) on delete cascade
);

create index if not exists shopping_purchases_list on shopping_purchases (list_id);

-- Equivalencia revisada (por ahora, 1 ud ≈ X g) ligada al formato exacto del producto.
create table if not exists product_equivalences (
  household_id uuid not null references households on delete cascade,
  context text not null,
  product_id text not null,
  format text not null,
  piece_grams numeric not null check (piece_grams > 0),
  updated_at timestamptz not null default now(),
  primary key (household_id, context, product_id)
);

-- «Tengo todo» y lo marcado como comprado también por cantidades, no solo por un booleano.
alter table shopping_list_ingredients
  add column if not exists have_amounts jsonb,
  add column if not exists bought_amounts jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shopping_list_ingredients_have_amounts') then
    alter table shopping_list_ingredients add constraint shopping_list_ingredients_have_amounts
      check (have_amounts is null or jsonb_typeof(have_amounts) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shopping_list_ingredients_bought_amounts') then
    alter table shopping_list_ingredients add constraint shopping_list_ingredients_bought_amounts
      check (bought_amounts is null or jsonb_typeof(bought_amounts) = 'array');
  end if;
end $$;

alter table shopping_purchases enable row level security;
alter table product_equivalences enable row level security;

drop policy if exists shopping_purchases_member on shopping_purchases;
create policy shopping_purchases_member on shopping_purchases for all
  using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists product_equivalences_member on product_equivalences;
create policy product_equivalences_member on product_equivalences for all
  using (is_member(household_id)) with check (is_member(household_id));

grant select, insert, update, delete on shopping_purchases, product_equivalences to authenticated;

-- Sincronización entre los dos móviles.
do $$
declare t text;
begin
  foreach t in array array['shopping_purchases', 'product_equivalences'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
