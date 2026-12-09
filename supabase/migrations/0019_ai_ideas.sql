-- 0019: «Ideas con IA» (docs/mockup/ia/).
-- · dishes.ai_created_at: platos guardados desde una propuesta de la IA («Nuevos de la IA»).
-- · ai_preferences: «Gustos para la IA» del hogar.
-- · ai_usage: peticiones del día por hogar; solo el servidor (service_role) las cuenta.
-- · save_ai_dish(): guarda plato, ingredientes nuevos y receta en una sola transacción.

alter table dishes add column if not exists ai_created_at timestamptz;

create table if not exists ai_preferences (
  household_id uuid primary key references households on delete cascade,
  dislikes text[] not null default '{}',
  allergies text[] not null default '{}',
  cooking_for_two boolean not null default true,
  tupper boolean not null default false,
  air_fryer boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 500),
  updated_at timestamptz not null default now()
);

create table if not exists ai_usage (
  household_id uuid not null references households on delete cascade,
  day date not null,
  requests integer not null default 0 check (requests >= 0),
  primary key (household_id, day)
);

alter table ai_preferences enable row level security;
alter table ai_usage enable row level security;

drop policy if exists ai_preferences_member on ai_preferences;
create policy ai_preferences_member on ai_preferences for all
  using (is_member(household_id)) with check (is_member(household_id));

-- Los miembros pueden ver cuántas llevan hoy; escribir, solo el servidor.
drop policy if exists ai_usage_member_read on ai_usage;
create policy ai_usage_member_read on ai_usage for select using (is_member(household_id));

grant select, insert, update, delete on ai_preferences to authenticated;
revoke all on ai_usage from anon, authenticated;
grant select on ai_usage to authenticated;
grant all on ai_usage to service_role;

-- Suma una petición si queda cupo hoy (hora de Madrid). Devuelve false si ya se ha llegado al límite.
create or replace function public.ai_take_quota(p_household uuid, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Europe/Madrid')::date;
  v_count integer;
begin
  insert into ai_usage (household_id, day, requests) values (p_household, v_day, 1)
  on conflict (household_id, day) do update
    set requests = ai_usage.requests + 1
    where ai_usage.requests < p_limit
  returning requests into v_count;
  return v_count is not null;
end;
$$;

revoke all on function public.ai_take_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.ai_take_quota(uuid, integer) to service_role;

-- Guarda una propuesta revisada. Se ejecuta con los permisos de quien la llama (RLS del hogar).
-- p_dish: campos del plato. p_ingredients: [{ingredient_id?, name, name_norm, section, quantity, unit}].
create or replace function public.save_ai_dish(
  p_household uuid,
  p_dish jsonb,
  p_steps text,
  p_ingredients jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_dish uuid;
  v_ing uuid;
  i jsonb;
begin
  if not is_member(p_household) then
    raise exception 'No perteneces a este hogar' using errcode = '42501';
  end if;

  insert into dishes (
    household_id, name, slot_fit, carb, protein, veg_level, heaviness, effort, main_ingredient,
    tags, preference, notes, role, recipe_steps, ingredients_status, ai_created_at
  ) values (
    p_household,
    btrim(p_dish->>'name'),
    (p_dish->>'slot_fit')::slot_fit,
    (p_dish->>'carb')::carb_source,
    (p_dish->>'protein')::protein_source,
    (p_dish->>'veg_level')::smallint,
    (p_dish->>'heaviness')::smallint,
    (p_dish->>'effort')::effort_level,
    btrim(p_dish->>'main_ingredient'),
    coalesce(array(select jsonb_array_elements_text(p_dish->'tags')), '{}'),
    (p_dish->>'preference')::smallint,
    nullif(btrim(coalesce(p_dish->>'notes', '')), ''),
    'plato',
    nullif(btrim(coalesce(p_steps, '')), ''),
    'revisado',
    now()
  ) returning id into v_dish;

  for i in select * from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb)) loop
    v_ing := nullif(i->>'ingredient_id', '')::uuid;
    if v_ing is null then
      insert into ingredients (household_id, name, name_norm, section)
      values (p_household, btrim(i->>'name'), i->>'name_norm', coalesce(i->>'section', 'Otros'))
      on conflict (household_id, name_norm) do update set name = ingredients.name
      returning id into v_ing;
    end if;
    insert into dish_ingredients (household_id, dish_id, ingredient_id, quantity, unit)
    values (
      p_household, v_dish, v_ing,
      nullif(i->>'quantity', '')::numeric,
      case when nullif(i->>'quantity', '') is null then null else (i->>'unit')::ingredient_unit end
    )
    on conflict (dish_id, ingredient_id) do nothing;
  end loop;

  return v_dish;
end;
$$;

revoke all on function public.save_ai_dish(uuid, jsonb, text, jsonb) from public, anon;
grant execute on function public.save_ai_dish(uuid, jsonb, text, jsonb) to authenticated;
