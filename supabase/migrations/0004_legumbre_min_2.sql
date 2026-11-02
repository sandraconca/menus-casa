-- 0004_legumbre_min_2.sql · Legumbres mínimo: 3 → 2 por semana.
-- Con solo 3 platos de legumbre, el mínimo de 3 choca con "no repetir plato en 10 días".
-- Se puede volver a subir desde Ajustes cuando haya más platos de legumbre.

-- Hogares existentes (solo si siguen con el valor por defecto).
update rules
set params = jsonb_set(params, '{min}', '2')
where code = 'protein_min'
  and params->'protein' = '["legumbre"]'::jsonb
  and params->'min' = '3'::jsonb;

-- Hogares nuevos: misma función que en 0002, con el nuevo valor.
create or replace function public.seed_default_rules(hid uuid) returns void
language sql as $$
  insert into rules (household_id, code, label, kind, params, weight) values
    (hid, 'no_repeat_dish',      'No repetir plato en 10 días',                                    'dura',   '{"days": 10}', 1),
    (hid, 'no_consecutive_main', 'No repetir ingrediente principal el mismo día ni días seguidos', 'dura',   '{}', 1),
    (hid, 'protein_min',         'Pescado mínimo',                     'blanda', '{"protein": ["pescado_blanco","pescado_azul","marisco"], "min": 3}', 10),
    (hid, 'protein_min',         'Pescado azul mínimo',                'blanda', '{"protein": ["pescado_azul"], "min": 1}', 4),
    (hid, 'protein_min',         'Legumbres mínimo',                   'blanda', '{"protein": ["legumbre"], "min": 2}', 8),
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

revoke execute on function public.seed_default_rules(uuid) from public, anon, authenticated;
