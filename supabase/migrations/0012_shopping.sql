-- 0012_shopping.sql · Lista de la compra sin catálogo (paso B, docs/plan-lista-compra-mercadona.md fase 2).
-- Lo que hay que comprar NO se guarda: la app lo calcula siempre desde el menú y las recetas. Aquí solo
-- van las decisiones (ya tengo, en el carro, quitado, básico pedido) y lo añadido a mano, para que
-- cambiar el menú actualice la lista sin perderlas.
-- Se puede ejecutar más de una vez: lo que ya exista se deja como está.

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'weekly_menus_household_id_id') then
    alter table weekly_menus add constraint weekly_menus_household_id_id unique (household_id, id);
  end if;
end $$;

-- Una lista por menú semanal; se crea al tocar algo por primera vez.
create table if not exists shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  menu_id uuid not null,
  -- Comensales (2): se guardan, sin selector en la interfaz.
  diners smallint not null default 2 check (diners > 0),
  created_at timestamptz not null default now(),
  unique (menu_id),
  unique (household_id, id),
  foreign key (household_id, menu_id) references weekly_menus (household_id, id) on delete cascade
);

-- Decisiones por ingrediente de la lista.
create table if not exists shopping_list_ingredients (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  list_id uuid not null,
  ingredient_id uuid not null,
  -- «Ya tengo»: cantidad en casa (en la unidad de la necesidad). «Todo» guarda la necesidad de ese
  -- momento: si luego el menú pide más, la diferencia vuelve a quedar pendiente.
  have_qty numeric check (have_qty is null or have_qty >= 0),
  have_unit ingredient_unit,
  -- «Todo» en ingredientes sin una sola cantidad (al gusto o en varias unidades).
  have_all boolean not null default false,
  -- En el carro. bought_qty = lo que faltaba al marcarlo: si sube, deja de contar como cogido.
  bought boolean not null default false,
  bought_qty numeric check (bought_qty is null or bought_qty >= 0),
  -- Quitado de la lista («Quitar de la lista»); se puede recuperar.
  excluded boolean not null default false,
  -- Básico que se ha pedido en «¿Te falta algún básico?».
  wanted boolean not null default false,
  updated_at timestamptz not null default now(),
  check (have_qty is null or have_unit is not null),
  unique (list_id, ingredient_id),
  foreign key (household_id, list_id) references shopping_lists (household_id, id) on delete cascade,
  foreign key (household_id, ingredient_id) references ingredients (household_id, id) on delete cascade
);

-- Lo añadido a mano (papel de cocina, fruta…).
create table if not exists shopping_list_extras (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  list_id uuid not null,
  name text not null check (btrim(name) <> ''),
  section text not null default 'Otros'
    check (section in ('Fruta y verdura', 'Carne y pescado', 'Refrigerados', 'Despensa', 'Congelados', 'Otros')),
  bought boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (household_id, list_id) references shopping_lists (household_id, id) on delete cascade
);

create index if not exists shopping_list_extras_list on shopping_list_extras (list_id);

alter table shopping_lists enable row level security;
alter table shopping_list_ingredients enable row level security;
alter table shopping_list_extras enable row level security;

drop policy if exists shopping_lists_member on shopping_lists;
create policy shopping_lists_member on shopping_lists for all
  using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists shopping_list_ingredients_member on shopping_list_ingredients;
create policy shopping_list_ingredients_member on shopping_list_ingredients for all
  using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists shopping_list_extras_member on shopping_list_extras;
create policy shopping_list_extras_member on shopping_list_extras for all
  using (is_member(household_id)) with check (is_member(household_id));

grant select, insert, update, delete on shopping_lists, shopping_list_ingredients, shopping_list_extras to authenticated;

-- Sincronización entre los dos móviles (como 0009). Se puede ejecutar más de una vez.
do $$
declare t text;
begin
  foreach t in array array['shopping_lists', 'shopping_list_ingredients', 'shopping_list_extras'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
