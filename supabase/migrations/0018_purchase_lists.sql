-- 0018: lista permanente «Próxima compra», independiente del menú semanal.
-- No toca shopping_lists ni las listas semanales existentes. Las columnas antiguas de cantidades
-- se conservan, pero esta lista solo guarda producto/texto y estado de compra.

create table if not exists purchase_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  status text not null default 'active' check (status in ('active', 'completed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (household_id, id)
);

-- Una sola lista activa por hogar; la restricción resuelve la carrera de los dos móviles.
create unique index if not exists purchase_lists_one_active
  on purchase_lists (household_id)
  where status = 'active';

create table if not exists purchase_list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  list_id uuid not null,
  product_id text,
  context text,
  name text not null check (btrim(name) <> ''),
  section text not null default 'Otros'
    check (section in ('Fruta y verdura', 'Carne y pescado', 'Refrigerados', 'Despensa', 'Congelados', 'Otros')),
  -- Identidad normalizada solo para textos: no se fusionan alimentos parecidos.
  name_key text not null,
  status text not null default 'pending' check (status in ('pending', 'cart', 'bought')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((product_id is null and context is null) or (product_id is not null and context is not null)),
  foreign key (household_id, list_id) references purchase_lists (household_id, id) on delete cascade
);

create index if not exists purchase_list_items_list on purchase_list_items (list_id);
create unique index if not exists purchase_list_items_product
  on purchase_list_items (list_id, product_id)
  where product_id is not null;
create unique index if not exists purchase_list_items_text
  on purchase_list_items (list_id, name_key)
  where product_id is null;

create table if not exists purchase_favorites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  product_id text not null,
  context text not null,
  name text not null,
  section text not null default 'Otros'
    check (section in ('Fruta y verdura', 'Carne y pescado', 'Refrigerados', 'Despensa', 'Congelados', 'Otros')),
  created_at timestamptz not null default now(),
  unique (household_id, product_id)
);

alter table purchase_lists enable row level security;
alter table purchase_list_items enable row level security;
alter table purchase_favorites enable row level security;

drop policy if exists purchase_lists_member on purchase_lists;
create policy purchase_lists_member on purchase_lists for all
  using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists purchase_list_items_member on purchase_list_items;
create policy purchase_list_items_member on purchase_list_items for all
  using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists purchase_favorites_member on purchase_favorites;
create policy purchase_favorites_member on purchase_favorites for all
  using (is_member(household_id)) with check (is_member(household_id));

grant select, insert, update, delete on purchase_lists, purchase_list_items, purchase_favorites to authenticated;

-- Cierre atómico: archiva la lista, confirma los artículos elegidos y copia los pendientes a una
-- nueva lista activa. La lista anterior se conserva para el historial.
create or replace function public.finish_purchase_list(p_list uuid, p_bought uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  h uuid;
  next_id uuid;
begin
  select household_id into h
  from purchase_lists
  where id = p_list and status = 'active';
  if h is null or not is_member(h) then
    raise exception 'lista activa no encontrada o sin permiso';
  end if;

  update purchase_list_items
     set status = 'bought', updated_at = now()
   where list_id = p_list and id = any(coalesce(p_bought, '{}'::uuid[]));

  update purchase_lists
     set status = 'completed', completed_at = now()
   where id = p_list;

  insert into purchase_lists (household_id) values (h)
  on conflict do nothing;

  select id into next_id
  from purchase_lists
  where household_id = h and status = 'active'
  limit 1;

  insert into purchase_list_items
    (household_id, list_id, product_id, context, name, section, name_key, status)
  select household_id, next_id, product_id, context, name, section, name_key, 'pending'
  from purchase_list_items
  where list_id = p_list and status <> 'bought'
  on conflict do nothing;

  return next_id;
end;
$$;

revoke all on function public.finish_purchase_list(uuid, uuid[]) from public, anon;
grant execute on function public.finish_purchase_list(uuid, uuid[]) to authenticated;

-- Realtime para los dos móviles.
do $$
declare t text;
begin
  foreach t in array array['purchase_lists', 'purchase_list_items', 'purchase_favorites'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
