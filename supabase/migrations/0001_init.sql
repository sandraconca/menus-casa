-- 0001_init.sql · Esquema inicial (docs/especificacion.md, sección 2)
-- Ejecutar una sola vez en Supabase → SQL Editor.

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

-- Evita duplicados que solo se diferencian en mayúsculas o espacios ("Cocido" / " cocido ").
create unique index dishes_household_name_norm
  on dishes (household_id, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')));

create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger dishes_set_updated_at before update on dishes
  for each row execute function public.set_updated_at();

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
