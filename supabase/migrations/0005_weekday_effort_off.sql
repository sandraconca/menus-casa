-- 0005_weekday_effort_off.sql · «Platos sencillos entre semana» desactivada por defecto.
-- Se puede volver a activar desde Ajustes.

-- Hogares existentes.
update rules set active = false where code = 'weekday_effort';

-- Hogares nuevos: misma función que en 0004, con weekday_effort desactivada.
create or replace function public.seed_default_rules(hid uuid) returns void
language sql as $$
  insert into rules (household_id, code, label, kind, params, weight, active) values
    (hid, 'no_repeat_dish',      'No repetir plato en 10 días',                                    'dura',   '{"days": 10}', 1, true),
    (hid, 'no_consecutive_main', 'No repetir ingrediente principal el mismo día ni días seguidos', 'dura',   '{}', 1, true),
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
    (hid, 'protein_same_day',    'Proteína distinta en comida y cena', 'blanda', '{}', 5, true),
    (hid, 'recency_bonus',       'Premiar platos no comidos hace tiempo', 'blanda', '{"weeks": 3}', 3, true),
    (hid, 'preference_bonus',    'Premiar favoritos',                  'blanda', '{}', 2, true),
    (hid, 'weekday_effort',      'Platos sencillos entre semana',      'blanda', '{"weekdays": [1,2,3,4], "avoid": "elaborado"}', 3, false);
$$;

revoke execute on function public.seed_default_rules(uuid) from public, anon, authenticated;
