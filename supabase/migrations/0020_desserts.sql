-- 0020_desserts.sql · Postres: recetas del recetario que nunca entran en el menú semanal.
-- Requiere 0019 (save_ai_dish). Ejecutar una sola vez en Supabase → SQL Editor.
-- · dish_role: nuevo valor «postre» (el generador solo usa «plato»; los acompañamientos, aparte).
-- · save_ai_dish: guarda el tipo que se elige en «Revisar y guardar» al importar una receta.

alter type dish_role add value if not exists 'postre';

-- Igual que en 0019, salvo el tipo (role).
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
    -- Solo «plato» o «postre»: cualquier otro valor (o ninguno, apps sin actualizar) se guarda como plato.
    (case when p_dish->>'role' = 'postre' then 'postre' else 'plato' end)::dish_role,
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
