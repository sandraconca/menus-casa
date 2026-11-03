-- 0010_ingredients.sql · Ingredientes y cantidades de cada plato (paso A de la lista de la compra,
-- docs/plan-lista-compra-mercadona.md, fase 1). Solo añade: no cambia datos existentes salvo
-- desactivar «Pizza integral» (el plato genérico; las de anchoa y la de pavo siguen activas).

create type ingredient_unit as enum ('g', 'ml', 'ud');
create type ingredients_status as enum ('pendiente', 'revisado');

-- Raciones para las que están escritas las cantidades, y si los ingredientes ya están revisados.
alter table dishes
  add column servings_base smallint not null default 2 check (servings_base > 0),
  add column ingredients_status ingredients_status not null default 'pendiente';

-- Para que las tablas nuevas apunten a platos del mismo hogar (clave compuesta).
alter table dishes add constraint dishes_household_id_id unique (household_id, id);

create table ingredients (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  name text not null check (btrim(name) <> ''),
  -- Minúsculas, sin tildes ni espacios sobrantes (lo calcula la app): evita «Cebolla» y «cebolla ».
  name_norm text not null check (name_norm <> ''),
  section text not null default 'Otros'
    check (section in ('Fruta y verdura', 'Carne y pescado', 'Refrigerados', 'Despensa', 'Congelados', 'Otros')),
  -- Básicos (especias, ajo, salsas…): no entran en la lista de la compra salvo que se pidan.
  is_basic boolean not null default false,
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (household_id, name_norm),
  unique (household_id, id)
);

create table dish_ingredients (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  dish_id uuid not null,
  ingredient_id uuid not null,
  -- null = cantidad sin definir («al gusto»): queda pendiente, nunca cuenta como cero.
  quantity numeric check (quantity is null or quantity > 0),
  unit ingredient_unit,
  note text,
  created_at timestamptz not null default now(),
  check (quantity is null or unit is not null),
  unique (dish_id, ingredient_id),
  foreign key (household_id, dish_id) references dishes (household_id, id) on delete cascade,
  foreign key (household_id, ingredient_id) references ingredients (household_id, id) on delete restrict
);

create index dish_ingredients_dish on dish_ingredients (dish_id);

alter table ingredients enable row level security;
alter table dish_ingredients enable row level security;

create policy ingredients_member on ingredients for all
  using (is_member(household_id)) with check (is_member(household_id));
create policy dish_ingredients_member on dish_ingredients for all
  using (is_member(household_id)) with check (is_member(household_id));

grant select, insert, update, delete on ingredients, dish_ingredients to authenticated;

-- Ya no se usa: queda desactivado (no se borra, por el historial de menús).
update dishes set active = false where lower(btrim(name)) = 'pizza integral';
