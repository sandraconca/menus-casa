-- 0002_seed_rules.sql · Reglas por defecto (docs/especificacion.md, sección 3)
-- Las reglas se crean solas para cada hogar nuevo (trigger al insertar en households).
-- Las reglas duras no usan peso: se guardan con weight = 1.

create function public.seed_default_rules(hid uuid) returns void
language sql as $$
  insert into rules (household_id, code, label, kind, params, weight) values
    (hid, 'no_repeat_dish',      'No repetir plato en 10 días',                                    'dura',   '{"days": 10}', 1),
    (hid, 'no_consecutive_main', 'No repetir ingrediente principal el mismo día ni días seguidos', 'dura',   '{}', 1),
    (hid, 'protein_min',         'Pescado mínimo',                     'blanda', '{"protein": ["pescado_blanco","pescado_azul","marisco"], "min": 3}', 10),
    (hid, 'protein_min',         'Pescado azul mínimo',                'blanda', '{"protein": ["pescado_azul"], "min": 1}', 4),
    (hid, 'protein_min',         'Legumbres mínimo',                   'blanda', '{"protein": ["legumbre"], "min": 3}', 8),
    (hid, 'protein_max',         'Carne máximo',                       'blanda', '{"protein": ["carne_blanca","carne_roja","procesada"], "max": 3}', 8),
    (hid, 'protein_max',         'Procesada máximo',                   'blanda', '{"protein": ["procesada"], "max": 1}', 6),
    (hid, 'protein_max',         'Huevo máximo',                       'blanda', '{"protein": ["huevo"], "max": 4}', 4),
    (hid, 'carb_max_per_type',   'Cada hidrato máximo 2 veces',        'blanda', '{"max": 2, "except": ["ninguno"]}', 6),
    (hid, 'carb_same_day',       'Hidrato distinto en comida y cena',  'blanda', '{}', 5),
    (hid, 'veg_daily',           'Verdura todos los días',             'blanda', '{"min_level": 1}', 8),
    (hid, 'veg_dinner_bonus',    'Verdura protagonista en la cena',    'blanda', '{}', 2),
    (hid, 'heaviness_pair',      'Comida y cena complementarias',      'blanda', '{"max_sum": 4}', 6),
    (hid, 'protein_same_day',    'Proteína distinta en comida y cena', 'blanda', '{}', 5),
    (hid, 'recency_bonus',       'Premiar platos no comidos hace tiempo', 'blanda', '{"weeks": 3}', 3),
    (hid, 'preference_bonus',    'Premiar favoritos',                  'blanda', '{}', 2),
    (hid, 'weekday_effort',      'Platos sencillos entre semana',      'blanda', '{"weekdays": [1,2,3,4], "avoid": "elaborado"}', 3);
$$;

create function public.households_seed_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform seed_default_rules(new.id);
  return new;
end;
$$;

create trigger households_after_insert after insert on households
  for each row execute function public.households_seed_rules();

-- Solo el trigger (y el editor SQL) deben poder ejecutar estas funciones.
revoke execute on function public.seed_default_rules(uuid) from public, anon, authenticated;
revoke execute on function public.households_seed_rules() from public, anon, authenticated;

-- Hogares que ya existieran antes de esta migración y no tengan reglas.
select seed_default_rules(h.id)
from households h
where not exists (select 1 from rules r where r.household_id = h.id);
