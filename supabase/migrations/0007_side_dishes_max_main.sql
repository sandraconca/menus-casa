-- 0007_side_dishes_max_main.sql · Acompañamientos y límite semanal por ingrediente principal
-- (docs/especificacion.md, sección 7).

-- A) Acompañamientos ---------------------------------------------------------------------------
-- Un acompañamiento nunca ocupa un hueco solo: se añade a un plato en menu_slots.side_dish_id.
create type dish_role as enum ('plato', 'acompanamiento');

alter table dishes add column role dish_role not null default 'plato';
alter table menu_slots add column side_dish_id uuid references dishes on delete set null;

update dishes set role = 'acompanamiento' where lower(btrim(name)) = 'verduritas en tempura';

-- B) Ingrediente principal máximo 1 vez por semana ---------------------------------------------
update dishes set main_ingredient = 'carne picada'
  where lower(btrim(name)) = 'albóndigas con verduras y salsa de tomate';

-- Hogares existentes: no_consecutive_main pasa a ser max_main_per_week (conserva su id y si está activa).
update rules
   set code   = 'max_main_per_week',
       label  = 'Ingrediente principal máximo 1 vez por semana',
       params = '{"default": 1, "limits": {"pollo": null, "atún": null, "carne picada": 2, "huevo": 2}}'
 where code = 'no_consecutive_main';

insert into rules (household_id, code, label, kind, params, weight, active)
select h.id, 'max_main_per_week', 'Ingrediente principal máximo 1 vez por semana', 'dura',
       '{"default": 1, "limits": {"pollo": null, "atún": null, "carne picada": 2, "huevo": 2}}', 1, true
  from households h
 where not exists (select 1 from rules r where r.household_id = h.id and r.code = 'max_main_per_week');

-- Hogares nuevos: misma función que en 0006, con max_main_per_week en lugar de no_consecutive_main.
create or replace function public.seed_default_rules(hid uuid) returns void
language sql as $$
  insert into rules (household_id, code, label, kind, params, weight, active) values
    (hid, 'no_repeat_dish',      'No repetir plato en 10 días',                     'dura',   '{"days": 10}', 1, true),
    (hid, 'max_main_per_week',   'Ingrediente principal máximo 1 vez por semana',   'dura',   '{"default": 1, "limits": {"pollo": null, "atún": null, "carne picada": 2, "huevo": 2}}', 1, true),
    (hid, 'protein_min',         'Pescado mínimo',                     'blanda', '{"protein": ["pescado_blanco","pescado_azul","marisco"], "min": 3}', 10, true),
    (hid, 'protein_min',         'Pescado azul mínimo',                'blanda', '{"protein": ["pescado_azul"], "min": 1}', 4, true),
    (hid, 'protein_min',         'Legumbres mínimo',                   'blanda', '{"protein": ["legumbre"], "min": 2}', 8, true),
    (hid, 'protein_max',         'Carne máximo',                       'blanda', '{"protein": ["carne_blanca","carne_roja","procesada"], "max": 3}', 8, true),
    (hid, 'protein_max',         'Procesada máximo',                   'blanda', '{"protein": ["procesada"], "max": 1}', 6, true),
    (hid, 'protein_max',         'Huevo máximo',                       'blanda', '{"protein": ["huevo"], "max": 4}', 4, true),
    (hid, 'carb_max_per_type',   'Cada hidrato máximo 2 veces',        'blanda', '{"max": 2, "except": ["ninguno"]}', 6, true),
    (hid, 'carb_same_day',       'Hidrato distinto en comida y cena',  'blanda', '{}', 5, true),
    (hid, 'veg_daily',           'Verdura todos los días',             'blanda', '{"min_level": 1}', 8, true),
    (hid, 'veg_dinner_bonus',    'Verdura protagonista en la cena',    'blanda', '{}', 2, true),
    (hid, 'heaviness_pair',      'Comida y cena complementarias',      'blanda', '{"max_sum": 4}', 6, true),
    (hid, 'protein_same_day',    'Proteína distinta en comida y cena', 'blanda', '{}', 12, true),
    (hid, 'recency_bonus',       'Premiar platos no comidos hace tiempo', 'blanda', '{"weeks": 3}', 3, true),
    (hid, 'preference_bonus',    'Premiar favoritos',                  'blanda', '{}', 2, true),
    (hid, 'weekday_effort',      'Platos sencillos entre semana',      'blanda', '{"weekdays": [1,2,3,4], "avoid": "elaborado"}', 3, false);
$$;

revoke execute on function public.seed_default_rules(uuid) from public, anon, authenticated;
